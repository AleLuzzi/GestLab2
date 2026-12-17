"""Main FastAPI per il backend SaaS di GestLab.

Riutilizza il core applicativo (``core.services``) esponendo le API REST
multi-tenant. Avvio: ``python -m uvicorn saas.main:app --reload``

L'autenticazione estrae il ``tenant_id`` dal JWT; i repository del core
filtrano tutti i dati per ``tenant_id`` (multi-tenancy reale, modello A:
schema condiviso). Il client non deve mai inviare il ``tenant_id``.
"""

import json
import logging
import os
import time
import uuid
from datetime import date
from logging.handlers import RotatingFileHandler

import mysql.connector
from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from core.env import is_production_environment, valida_hosting_gestito
from saas import auth, errori_operatore, osservabilita

valida_hosting_gestito()
osservabilita.avvia_error_tracking()
from saas.repositories import (
    audit_repo,
    categorie_carcassa_repo,
    categorie_repo,
    paesi_repo,
    print_repo,
    tenant_repo,
    tracciabilita_repo,
)
from saas.services import export_tenant, login_guard, password_reset, postazione, sessioni
from saas.services import vendite as vendite_service
from saas.services.denominazione_bovina import DenominazioneBovinaNonCoerente
from saas.schemas import (
    AuditLogOut,
    DdtCreate,
    DipendenteCreate,
    DipendenteOut,
    DipendenteUpdate,
    DispositivoCreate,
    EtichettaCreate,
    LoginRequest,
    LogoutRequest,
    MessaggioResponse,
    PasswordDimenticataRequest,
    PasswordReimpostaRequest,
    CategoriaCarcassaCreate,
    CategoriaCarcassaOut,
    CategoriaCarcassaUpdate,
    CategoriaCreate,
    CategoriaOut,
    CategoriaUpdate,
    PaeseCreate,
    PaeseOut,
    PaeseUpdate,
    PrintJobCreate,
    PrintJobOut,
    ProgressiviOut,
    ProgressiviWrite,
    RepartoCreate,
    RepartoOut,
    RepartoUpdate,
    RettificaLottoCreate,
    RicettaCreate,
    RicettaOut,
    RicettaUpdate,
    FornitoreCreate,
    FornitoreOut,
    FornitoreUpdate,
    IngressoMerceCreate,
    ArticoloCreate,
    ArticoloOut,
    ArticoloUpdate,
    ListinoArticoloOut,
    IngressoTracciatoCreate,
    LavorazioneCreate,
    DisconnettiPostazioneRequest,
    OperatorePostazioneOut,
    RefreshRequest,
    SbloccaPostazioneRequest,
    ScontrinoCreate,
    SoggettoCreate,
    SoggettoOut,
    SoggettoUpdate,
    TenantCreate,
    TenantOsaUpdate,
    TokenResponse,
    UtenteCreate,
    VenditaCreate,
    VenditaCompletaCreate,
    VenditaRigheCreate,
)

from core.repositories.soggetti import FornitoreConStoricoError, FornitoreNonValido
from core.repositories import dipendenti as dipendenti_repo
from core.services import dipendenti as dipendenti_service
from core.services import reparti as reparti_service
from core.services import fornitori as fornitori_service
from core.services import lotti as lotti_service
from core.services import printing as printing_service
from core.services import barcode as barcode_service
from core.services import progressivi as progressivi_service
from core.services import soggetti as soggetti_service
_PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_LOG_DIR = os.environ.get("GESTLAB_LOG_DIR", os.path.join(_PROJECT_DIR, "logs"))
os.makedirs(_LOG_DIR, exist_ok=True)

logger = logging.getLogger("gestlab.saas")
logger.setLevel(logging.INFO)
logger.propagate = False
if not any(getattr(handler, "_gestlab_file_handler", False) for handler in logger.handlers):
    file_handler = RotatingFileHandler(
        os.path.join(_LOG_DIR, "gestlab-saas.log"),
        maxBytes=5 * 1024 * 1024,
        backupCount=5,
        encoding="utf-8",
    )
    file_handler._gestlab_file_handler = True
    file_handler.setFormatter(
        logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s")
    )
    logger.addHandler(file_handler)

app = FastAPI(
    title="GestLab SaaS API",
    description="API REST multi-tenant per la gestione laboratorio.",
    version="0.1.0",
)

# ------------------------------------------------------------------------- #
#  Web App frontend (static files)
# ------------------------------------------------------------------------- #
# Serve la console web (SPA vanilla) dalla cartella `web/`. Gli asset sono
# raggiungibili sotto /static e la radice restituisce index.html.
_WEB_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web")
app.mount("/static", StaticFiles(directory=_WEB_DIR), name="static")


def percorso_documentazione_sviluppatore(path):
    """Swagger, ReDoc e schema OpenAPI: schermate da sviluppatore, non da banco."""
    percorso = path.split("?", 1)[0]
    if len(percorso) > 1:
        percorso = percorso.rstrip("/")
    return (
        percorso in {"/docs", "/redoc", "/openapi.json"}
        or percorso.startswith("/docs/")
        or percorso.startswith("/redoc/")
    )


@app.middleware("http")
async def chiudi_documentazione_produzione(request: Request, call_next):
    """In produzione /docs non è pubblicato. Staging e sviluppo locale restano aperti."""
    if is_production_environment() and percorso_documentazione_sviluppatore(request.url.path):
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Non disponibile."},
        )
    return await call_next(request)


@app.middleware("http")
async def registra_accesso(request: Request, call_next):
    """Log operativo di metodo, percorso, stato e durata. Senza query string."""
    inizio = time.perf_counter()
    response = await call_next(request)
    osservabilita.riga_accesso(
        request.method,
        request.url.path,
        response.status_code,
        time.perf_counter() - inizio,
    )
    return response


@app.exception_handler(RequestValidationError)
async def errori_validazione(request: Request, exc: RequestValidationError):
    """I dati rifiutati dallo schema diventano una frase italiana, non JSON."""
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": errori_operatore.messaggio_validazione(exc.errors())},
    )


@app.exception_handler(Exception)
async def errori_non_gestiti(request: Request, exc: Exception):
    """Le HTTPException restano le risposte applicative. Il resto è tracciato."""
    if isinstance(exc, HTTPException):
        return await http_exception_handler(request, exc)
    riferimento = osservabilita.registra_errore(request.method, request.url.path, exc)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": f"Errore interno. Riferimento assistenza: {riferimento}",
        },
    )


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(os.path.join(_WEB_DIR, "index.html"))


# ------------------------------------------------------------------------- #
#  Auth
# ------------------------------------------------------------------------- #

@app.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request):
    """Autentica un utente e restituisce access + refresh token."""
    email = payload.email.strip().lower()
    ip = request.client.host if request.client else "sconosciuto"
    try:
        login_guard.guard.controlla(f"email:{email}", login_guard.MAX_FALLIMENTI_EMAIL)
        login_guard.guard.controlla(f"ip:{ip}", login_guard.MAX_FALLIMENTI_IP)
    except login_guard.LimiteAccessoSuperato as exc:
        logger.warning("Login limitato per %s da %s", email, ip)
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Troppi tentativi di accesso. Riprova tra qualche minuto.",
            headers={"Retry-After": str(exc.secondi)},
        )

    utente = tenant_repo.trova_utente_by_email(payload.email)
    if (
        not utente
        or not utente["attivo"]
        or not auth.verify_password(payload.password, utente["password_hash"])
    ):
        login_guard.guard.registra_fallimento(f"email:{email}")
        login_guard.guard.registra_fallimento(f"ip:{ip}")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credenziali non valide")

    login_guard.guard.azzera(f"email:{email}")
    try:
        ambito = "terminale" if utente["ruolo"] == "terminale" else "utente"
        giorni = (
            auth.TERMINALE_REFRESH_DAYS
            if ambito == "terminale" and payload.ricorda_postazione
            else None
        )
        access, refresh = sessioni.apri_sessione(
            utente, ambito=ambito, giorni_refresh=giorni
        )
    except mysql.connector.Error:
        logger.exception("Sessione di accesso non registrata")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Impossibile aprire la sessione.",
        )
    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        email=utente["email"],
        ruolo="terminale" if ambito == "terminale" else utente["ruolo"],
        tenant_id=utente["tenant_id"],
    )


@app.post("/auth/refresh", response_model=TokenResponse)
def refresh_token(payload: RefreshRequest):
    """Ruota il refresh token e restituisce una nuova coppia."""
    try:
        access, refresh = sessioni.rinnova_sessione(payload.refresh_token)
    except mysql.connector.Error:
        logger.exception("Rinnovo della sessione non completato")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Impossibile rinnovare la sessione.",
        )
    return _risposta_token(access, refresh)


def _risposta_token(access: str, refresh: str) -> TokenResponse:
    """Il ruolo restituito è quello del token, non un ruolo riletto a parte."""
    info = auth.decode_token(access)
    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        email=info["sub"],
        ruolo=info["ruolo"],
        tenant_id=info["tenant_id"],
        dipendente_id=info.get("dipendente_id"),
        nome_operatore=info.get("nome_operatore"),
    )


def _email_audit(user: dict) -> str:
    """Identità da registrare nell'audit; il client non può indicarla."""
    email = str(user.get("sub") or "").strip()
    if not email:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Utente non identificato")
    return email


@app.get("/api/v1/audit", response_model=list[AuditLogOut])
def lista_audit(
    limite: int = Query(100, ge=1, le=200),
    user: dict = Depends(auth.require_roles("admin")),
):
    """Elenca le cancellazioni e le rettifiche del tenant corrente."""
    return audit_repo.lista(user["tenant_id"], limite)


@app.post("/auth/logout", response_model=MessaggioResponse)
def logout(payload: LogoutRequest):
    """Revoca la famiglia del refresh token e chiude la sessione."""
    try:
        sessioni.chiudi_sessione(payload.refresh_token)
    except mysql.connector.Error:
        logger.exception("Revoca della sessione non completata")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Impossibile chiudere la sessione.",
        )
    return MessaggioResponse(messaggio="Sessione chiusa.")


@app.get("/api/v1/postazione/operatori", response_model=list[OperatorePostazioneOut])
def elenco_operatori_postazione(user: dict = Depends(auth.get_terminale)):
    """Nomi degli operatori con PIN. Il token del terminale non vede altro."""
    return postazione.elenco_operatori(user["tenant_id"])


@app.post("/api/v1/postazione/sblocca", response_model=TokenResponse)
def sblocca_postazione(
    payload: SbloccaPostazioneRequest,
    request: Request,
    user: dict = Depends(auth.get_terminale),
):
    """Scambia il PIN con una sessione operatore, senza aprire le anagrafiche."""
    utente = tenant_repo.trova_utente_by_email(user.get("sub") or "")
    if (
        not utente
        or not utente["attivo"]
        or utente["ruolo"] != "terminale"
        or utente["tenant_id"] != user["tenant_id"]
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Terminale non più valido")
    ip = request.client.host if request.client else "sconosciuto"
    try:
        access, refresh, _nome = postazione.sblocca(
            utente, payload.dipendente_id, payload.pin, ip
        )
    except mysql.connector.Error:
        logger.exception("Sblocco operatore non completato")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Impossibile sbloccare l'operatore.",
        )
    return _risposta_token(access, refresh)


@app.post("/api/v1/postazione/disconnetti", response_model=MessaggioResponse)
def disconnetti_postazione(
    payload: DisconnettiPostazioneRequest,
    request: Request,
    user: dict = Depends(auth.get_terminale),
):
    """Chiude la postazione con la password di un admin dello stesso laboratorio."""
    ip = request.client.host if request.client else "sconosciuto"
    try:
        postazione.disconnetti(user["tenant_id"], payload.password, payload.refresh_token, ip)
    except mysql.connector.Error:
        logger.exception("Disconnessione della postazione non completata")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Impossibile disconnettere la postazione.",
        )
    return MessaggioResponse(messaggio="Postazione disconnessa.")


@app.post("/auth/password-dimenticata", response_model=MessaggioResponse)
def password_dimenticata(payload: PasswordDimenticataRequest):
    """Invia il collegamento di reset se l'utente esiste, senza rivelarlo."""
    try:
        messaggio = password_reset.richiedi_reimpostazione(payload.email)
    except password_reset.InvioEmailNonDisponibile as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))
    except mysql.connector.Error:
        logger.exception("Richiesta reset password non registrata")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Impossibile registrare la richiesta di reimpostazione.",
        )
    return MessaggioResponse(messaggio=messaggio)


@app.post("/auth/password-reimposta", response_model=MessaggioResponse)
def password_reimposta(payload: PasswordReimpostaRequest):
    """Imposta una nuova password se il token è valido e non ancora usato."""
    try:
        password_reset.reimposta_password(payload.token, payload.password)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    except password_reset.TokenResetNonValido as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    except mysql.connector.Error:
        logger.exception("Reimpostazione password non completata")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Impossibile aggiornare la password.",
        )
    return MessaggioResponse(messaggio="Password aggiornata. Ora puoi accedere.")


# ------------------------------------------------------------------------- #
#  Tenant / Utenti (solo admin)
# ------------------------------------------------------------------------- #

@app.post("/api/v1/tenant", status_code=status.HTTP_201_CREATED)
def crea_tenant(
    payload: TenantCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea un nuovo tenant (solo admin)."""
    tenant_id = tenant_repo.crea_tenant(payload.nome, payload.piano)
    return {"id": tenant_id, "nome": payload.nome, "piano": payload.piano}


@app.get("/api/v1/tenant/osa")
def leggi_dati_osa(user: dict = Depends(auth.require_roles("admin"))):
    """Restituisce i dati OSA del tenant dell'admin."""
    dati = tenant_repo.dati_osa(user["tenant_id"])
    if dati is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tenant non trovato")
    return dati


@app.put("/api/v1/tenant/osa")
def aggiorna_dati_osa(
    payload: TenantOsaUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna ragione sociale e sede OSA del tenant corrente."""
    if not tenant_repo.aggiorna_dati_osa(
        user["tenant_id"], payload.model_dump()
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tenant non trovato")
    return payload.model_dump()


@app.get("/api/v1/export/tenant")
def esporta_dati_tenant(
    formato: str = Query("json"),
    tenant_id: int | None = Query(None),
    user: dict = Depends(auth.require_roles("admin")),
):
    """Scarica in JSON o CSV i dati del laboratorio dell'admin."""
    if tenant_id is not None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Il laboratorio si ricava dall'accesso, non dalla richiesta.",
        )
    if formato not in ("json", "csv"):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Formato non valido: indicare json oppure csv.",
        )
    try:
        laboratorio = int(user["tenant_id"])
    except (TypeError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Utente non identificato")
    try:
        contenuto, media_type, nome_file = export_tenant.prepara(laboratorio, formato)
    except mysql.connector.Error:
        logger.exception("Export dati tenant non completato")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Impossibile esportare i dati del laboratorio.",
        )
    return Response(
        content=contenuto,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{nome_file}"'},
    )


@app.post("/api/v1/utenti", status_code=status.HTTP_201_CREATED)
def crea_utente(
    payload: UtenteCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea un utente nel tenant dell'admin corrente."""
    try:
        auth.valida_password(payload.password)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    tenant_id = user["tenant_id"]
    password_hash = auth.hash_password(payload.password)
    utente_id = tenant_repo.crea_utente(
        tenant_id, payload.email, password_hash, payload.ruolo
    )
    return {"id": utente_id, "email": payload.email, "ruolo": payload.ruolo}


# ------------------------------------------------------------------------- #
#  Dipendenti
# ------------------------------------------------------------------------- #

def _dipendente_out(dipendente, ha_pin=None) -> DipendenteOut:
    if ha_pin is None:
        ha_pin = bool(getattr(dipendente, "ha_pin", False))
    return DipendenteOut(
        id=dipendente.id,
        nome=dipendente.nome,
        cognome=dipendente.cognome,
        email=dipendente.email,
        reparto=dipendente.reparto,
        reparto_nome=getattr(dipendente, "reparto_nome", None),
        ha_pin=ha_pin,
    )


def _applica_pin(dipendente_id, tenant_id, pin, rimuovi=False):
    """Restituisce il nuovo stato del PIN, oppure None se non va toccato."""
    if rimuovi:
        dipendenti_repo.imposta_pin(dipendente_id, tenant_id, None)
        return False
    if pin:
        dipendenti_repo.imposta_pin(dipendente_id, tenant_id, auth.hash_password(pin))
        return True
    return None


@app.get("/api/v1/dipendenti", response_model=list[DipendenteOut])
def lista_dipendenti(user: dict = Depends(auth.get_current_user)):
    """Elenco dipendenti del tenant corrente."""
    dipendenti = dipendenti_service.lista_dipendenti(user["tenant_id"])
    return [_dipendente_out(d) for d in dipendenti]


@app.post("/api/v1/dipendenti", response_model=DipendenteOut, status_code=status.HTTP_201_CREATED)
def crea_dipendente(
    payload: DipendenteCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea un nuovo dipendente nel tenant corrente."""
    nuovo = dipendenti_service.crea_dipendente(
        nome=payload.nome,
        email=payload.email,
        reparto=payload.reparto,
        tenant_id=user["tenant_id"],
        cognome=payload.cognome,
    )
    ha_pin = _applica_pin(nuovo.id, user["tenant_id"], payload.pin) or False
    return _dipendente_out(nuovo, ha_pin)


@app.put("/api/v1/dipendenti/{dipendente_id}", response_model=DipendenteOut)
def aggiorna_dipendente(
    dipendente_id: int,
    payload: DipendenteUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna un dipendente esistente del tenant corrente."""
    dipendente = dipendenti_service.trova_dipendente(dipendente_id, user["tenant_id"])
    if not dipendente:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dipendente non trovato")

    dipendenti_service.aggiorna_dipendente(
        dipendente,
        nome=payload.nome,
        cognome=payload.cognome,
        email=payload.email,
        reparto=payload.reparto,
        tenant_id=user["tenant_id"],
    )
    ha_pin = _applica_pin(
        dipendente.id, user["tenant_id"], payload.pin, payload.rimuovi_pin
    )
    return _dipendente_out(dipendente, ha_pin)


@app.delete("/api/v1/dipendenti/{dipendente_id}", status_code=status.HTTP_204_NO_CONTENT)
def elimina_dipendente(
    dipendente_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Elimina un dipendente e registra l'operazione nell'audit del tenant."""
    dipendente = dipendenti_service.trova_dipendente(dipendente_id, user["tenant_id"])
    if not dipendente:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dipendente non trovato")
    dipendenti_service.elimina_dipendente(
        dipendente, user["tenant_id"], utente_email=_email_audit(user)
    )


def _errore_categoria_duplicata(exc):
    raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc


# ------------------------------------------------------------------------- #
#  Categorie
# ------------------------------------------------------------------------- #

@app.get("/api/v1/categorie", response_model=list[CategoriaOut])
def lista_categorie(user: dict = Depends(auth.get_current_user)):
    """Elenco categorie del tenant corrente, ordinato per nome."""
    return [
        CategoriaOut(id=categoria["id"], nome=categoria["nome"])
        for categoria in categorie_repo.lista_categorie(user["tenant_id"])
    ]


@app.post("/api/v1/categorie", response_model=CategoriaOut, status_code=status.HTTP_201_CREATED)
def crea_categoria(
    payload: CategoriaCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea una categoria nel tenant corrente."""
    try:
        categoria = categorie_repo.crea_categoria(user["tenant_id"], payload.nome)
    except categorie_repo.CategoriaDuplicata as exc:
        _errore_categoria_duplicata(exc)
    return CategoriaOut(id=categoria["id"], nome=categoria["nome"])


@app.put("/api/v1/categorie/{categoria_id}", response_model=CategoriaOut)
def aggiorna_categoria(
    categoria_id: int,
    payload: CategoriaUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Rinomina una categoria del tenant corrente."""
    try:
        categoria = categorie_repo.aggiorna_categoria(
            user["tenant_id"], categoria_id, payload.nome
        )
    except categorie_repo.CategoriaDuplicata as exc:
        _errore_categoria_duplicata(exc)
    if categoria is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Categoria non trovata")
    return CategoriaOut(id=categoria["id"], nome=categoria["nome"])


@app.delete("/api/v1/categorie/{categoria_id}", status_code=status.HTTP_204_NO_CONTENT)
def elimina_categoria(
    categoria_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Elimina una categoria del tenant corrente."""
    try:
        eliminata = categorie_repo.elimina_categoria(user["tenant_id"], categoria_id)
    except categorie_repo.CategoriaInUso as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    if not eliminata:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Categoria non trovata")


def _errore_paese_duplicato(exc):
    raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc


# ------------------------------------------------------------------------- #
#  Paesi
# ------------------------------------------------------------------------- #

@app.get("/api/v1/paesi", response_model=list[PaeseOut])
def lista_paesi(user: dict = Depends(auth.get_current_user)):
    """Elenco paesi del tenant corrente, ordinato per nome."""
    return [
        PaeseOut(id=paese["id"], nome=paese["nome"], codice=paese["codice"])
        for paese in paesi_repo.lista_paesi(user["tenant_id"])
    ]


@app.post("/api/v1/paesi", response_model=PaeseOut, status_code=status.HTTP_201_CREATED)
def crea_paese(
    payload: PaeseCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea un paese nel tenant corrente."""
    try:
        paese = paesi_repo.crea_paese(user["tenant_id"], payload.nome, payload.codice)
    except paesi_repo.PaeseDuplicato as exc:
        _errore_paese_duplicato(exc)
    return PaeseOut(id=paese["id"], nome=paese["nome"], codice=paese["codice"])


@app.put("/api/v1/paesi/{paese_id}", response_model=PaeseOut)
def aggiorna_paese(
    paese_id: int,
    payload: PaeseUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna nome o codice di un paese del tenant corrente."""
    try:
        paese = paesi_repo.aggiorna_paese(
            user["tenant_id"], paese_id, payload.nome, payload.codice
        )
    except paesi_repo.PaeseDuplicato as exc:
        _errore_paese_duplicato(exc)
    if paese is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Paese non trovato")
    return PaeseOut(id=paese["id"], nome=paese["nome"], codice=paese["codice"])


@app.delete("/api/v1/paesi/{paese_id}", status_code=status.HTTP_204_NO_CONTENT)
def elimina_paese(
    paese_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Elimina un paese del tenant corrente."""
    eliminato = paesi_repo.elimina_paese(user["tenant_id"], paese_id)
    if not eliminato:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Paese non trovato")


def _errore_categoria_carcassa(exc):
    raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc


def _categoria_carcassa_out(categoria):
    return CategoriaCarcassaOut(
        id=categoria["id"],
        codice=categoria["codice"],
        etichetta=categoria["etichetta"],
        categoria_articolo=categoria["categoria_articolo"],
        attivo=categoria["attivo"],
    )


# ------------------------------------------------------------------------- #
#  Categorie di carcassa
# ------------------------------------------------------------------------- #

@app.get("/api/v1/categorie-carcassa", response_model=list[CategoriaCarcassaOut])
def lista_categorie_carcassa(user: dict = Depends(auth.get_current_user)):
    """Elenco categorie di carcassa del tenant, anche quelle disattivate."""
    return [
        _categoria_carcassa_out(categoria)
        for categoria in categorie_carcassa_repo.lista_categorie_carcassa(
            user["tenant_id"]
        )
    ]


@app.post(
    "/api/v1/categorie-carcassa",
    response_model=CategoriaCarcassaOut,
    status_code=status.HTTP_201_CREATED,
)
def crea_categoria_carcassa(
    payload: CategoriaCarcassaCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Ricrea una lettera ufficiale mancante nel tenant corrente."""
    try:
        categoria = categorie_carcassa_repo.crea_categoria_carcassa(
            user["tenant_id"], payload.codice, payload.etichetta
        )
    except categorie_carcassa_repo.CategoriaCarcassaDuplicata as exc:
        _errore_categoria_carcassa(exc)
    except categorie_carcassa_repo.CodiceCarcassaNonAmmesso as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
    return _categoria_carcassa_out(categoria)


@app.put(
    "/api/v1/categorie-carcassa/{categoria_id}",
    response_model=CategoriaCarcassaOut,
)
def aggiorna_categoria_carcassa(
    categoria_id: int,
    payload: CategoriaCarcassaUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna etichetta o flag di una categoria di carcassa del tenant."""
    categoria = categorie_carcassa_repo.aggiorna_categoria_carcassa(
        user["tenant_id"], categoria_id, payload.etichetta, payload.attivo
    )
    if categoria is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Categoria di carcassa non trovata")
    return _categoria_carcassa_out(categoria)


@app.delete(
    "/api/v1/categorie-carcassa/{categoria_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def elimina_categoria_carcassa(
    categoria_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Elimina una categoria di carcassa del tenant corrente."""
    eliminata = categorie_carcassa_repo.elimina_categoria_carcassa(
        user["tenant_id"], categoria_id
    )
    if not eliminata:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Categoria di carcassa non trovata")


# ------------------------------------------------------------------------- #
#  Articoli
# ------------------------------------------------------------------------- #

@app.get("/api/v1/articoli", response_model=list[ArticoloOut])
def lista_articoli(user: dict = Depends(auth.get_current_user)):
    """Elenco articoli del tenant corrente."""
    return tracciabilita_repo.lista_articoli(user["tenant_id"])


@app.post(
    "/api/v1/articoli",
    response_model=ArticoloOut,
    status_code=status.HTTP_201_CREATED,
)
def crea_articolo(
    payload: ArticoloCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea un articolo nel tenant corrente."""
    try:
        return tracciabilita_repo.crea_articolo(
            user["tenant_id"],
            payload.codice,
            payload.nome,
            payload.categoria_id,
            payload.unita_misura,
            payload.utilizzabile_come_input,
            payload.ean,
            payload.prezzo_unitario,
        )
    except tracciabilita_repo.CategoriaNonDelTenant as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Categoria non trovata") from exc


@app.put("/api/v1/articoli/{articolo_id}", response_model=ArticoloOut)
def aggiorna_articolo(
    articolo_id: int,
    payload: ArticoloUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna un articolo del tenant corrente."""
    try:
        articolo = tracciabilita_repo.aggiorna_articolo(
            user["tenant_id"],
            articolo_id,
            payload.codice,
            payload.nome,
            payload.categoria_id,
            payload.unita_misura,
            payload.attivo,
            payload.utilizzabile_come_input,
            payload.ean,
            payload.prezzo_unitario,
            "ean" in payload.model_fields_set,
            "prezzo_unitario" in payload.model_fields_set,
        )
    except tracciabilita_repo.CategoriaNonDelTenant as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Categoria non trovata") from exc
    if articolo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Articolo non trovato")
    return articolo


@app.delete("/api/v1/articoli/{articolo_id}", status_code=status.HTTP_204_NO_CONTENT)
def disattiva_articolo(
    articolo_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Disattiva un articolo preservando i riferimenti dei lotti storici."""
    if not tracciabilita_repo.disattiva_articolo(
        user["tenant_id"], articolo_id, utente_email=_email_audit(user)
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Articolo non trovato")


# ------------------------------------------------------------------------- #
#  Ricette
# ------------------------------------------------------------------------- #

@app.get("/api/v1/ricette", response_model=list[RicettaOut])
def lista_ricette(user: dict = Depends(auth.get_current_user)):
    """Elenco ricette del tenant corrente."""
    return tracciabilita_repo.lista_ricette(user["tenant_id"])


@app.post(
    "/api/v1/ricette",
    response_model=RicettaOut,
    status_code=status.HTTP_201_CREATED,
)
def crea_ricetta(
    payload: RicettaCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea una ricetta associata a un articolo attivo del tenant corrente."""
    ricetta = tracciabilita_repo.crea_ricetta(
        user["tenant_id"],
        payload.nome,
        payload.articolo_id,
        payload.resa_attesa,
        payload.scarto_atteso,
        payload.ingredienti,
        payload.allergeni,
        payload.giorni_vita,
        payload.istruzioni_conservazione,
        payload.istruzioni_cottura,
    )
    if ricetta is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Articolo prodotto o ingrediente input non trovato o non utilizzabile",
        )
    return ricetta


@app.put("/api/v1/ricette/{ricetta_id}", response_model=RicettaOut)
def aggiorna_ricetta(
    ricetta_id: int,
    payload: RicettaUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna una ricetta del tenant corrente."""
    ricetta = tracciabilita_repo.aggiorna_ricetta(
        user["tenant_id"],
        ricetta_id,
        payload.nome,
        payload.articolo_id,
        payload.resa_attesa,
        payload.scarto_atteso,
        payload.attiva,
        payload.ingredienti,
        payload.allergeni,
        payload.giorni_vita,
        payload.istruzioni_conservazione,
        payload.istruzioni_cottura,
    )
    if ricetta is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Ricetta, articolo prodotto o ingrediente input non trovato o non utilizzabile",
        )
    return ricetta


@app.delete("/api/v1/ricette/{ricetta_id}", status_code=status.HTTP_204_NO_CONTENT)
def disattiva_ricetta(
    ricetta_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Disattiva una ricetta senza cancellarne la configurazione."""
    if not tracciabilita_repo.disattiva_ricetta(
        user["tenant_id"], ricetta_id, utente_email=_email_audit(user)
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ricetta non trovata")


# ------------------------------------------------------------------------- #
#  Reparti
# ------------------------------------------------------------------------- #

@app.get("/api/v1/reparti", response_model=list[RepartoOut])
def lista_reparti(user: dict = Depends(auth.get_current_user)):
    """Elenco reparti del tenant corrente."""
    reparti = reparti_service.lista_reparti(user["tenant_id"])
    return [
        RepartoOut(id=r.id, reparto=r.reparto, flag1_dip=r.flag1_dip, flag2_prod=r.flag2_prod)
        for r in reparti
    ]


@app.post("/api/v1/reparti", response_model=RepartoOut, status_code=status.HTTP_201_CREATED)
def crea_reparto(
    payload: RepartoCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea un nuovo reparto nel tenant corrente."""
    nuovo = reparti_service.crea_reparto(
        payload.reparto,
        payload.flag1_dip,
        payload.flag2_prod,
        user["tenant_id"],
    )
    return RepartoOut(id=nuovo.id, reparto=nuovo.reparto, flag1_dip=nuovo.flag1_dip, flag2_prod=nuovo.flag2_prod)


@app.put("/api/v1/reparti/{reparto_id}", response_model=RepartoOut)
def aggiorna_reparto(
    reparto_id: int,
    payload: RepartoUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna un reparto esistente del tenant corrente."""
    reparto = reparti_service.trova_reparto(reparto_id, user["tenant_id"])
    if not reparto:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reparto non trovato")

    reparti_service.aggiorna_reparto(
        reparto,
        nome=payload.reparto,
        flag1_dip=payload.flag1_dip,
        flag2_prod=payload.flag2_prod,
        tenant_id=user["tenant_id"],
    )
    return RepartoOut(id=reparto.id, reparto=reparto.reparto, flag1_dip=reparto.flag1_dip, flag2_prod=reparto.flag2_prod)


@app.delete("/api/v1/reparti/{reparto_id}", status_code=status.HTTP_204_NO_CONTENT)
def elimina_reparto(
    reparto_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Elimina un reparto del tenant corrente."""
    reparto = reparti_service.trova_reparto(reparto_id, user["tenant_id"])
    if not reparto:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reparto non trovato")
    reparti_service.elimina_reparto(
        reparto, user["tenant_id"], utente_email=_email_audit(user)
    )


# ------------------------------------------------------------------------- #
#  Fornitori
# ------------------------------------------------------------------------- #

@app.get("/api/v1/soggetti", response_model=list[SoggettoOut])
def lista_soggetti(user: dict = Depends(auth.get_current_user)):
    """Elenco anagrafiche del tenant corrente."""
    return soggetti_service.lista_soggetti(user["tenant_id"])


@app.get("/api/v1/soggetti/{soggetto_id}", response_model=SoggettoOut)
def dettaglio_soggetto(
    soggetto_id: int,
    user: dict = Depends(auth.get_current_user),
):
    """Restituisce un'anagrafica del tenant corrente."""
    soggetto = soggetti_service.trova_soggetto(user["tenant_id"], soggetto_id)
    if not soggetto:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Anagrafica non trovata")
    return soggetto


@app.post(
    "/api/v1/soggetti",
    response_model=SoggettoOut,
    status_code=status.HTTP_201_CREATED,
)
def crea_soggetto(
    payload: SoggettoCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea un'anagrafica con uno o entrambi i ruoli."""
    try:
        return soggetti_service.crea_soggetto(user["tenant_id"], payload.model_dump())
    except ValueError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(error)) from error


@app.put("/api/v1/soggetti/{soggetto_id}", response_model=SoggettoOut)
def aggiorna_soggetto(
    soggetto_id: int,
    payload: SoggettoUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna i dati anagrafici e i ruoli di un soggetto."""
    esistente = soggetti_service.trova_soggetto(user["tenant_id"], soggetto_id)
    if not esistente:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Anagrafica non trovata")

    dati = {
        campo: esistente[campo]
        for campo in (
            "denominazione",
            "tipo_soggetto",
            "nome",
            "cognome",
            "partita_iva",
            "codice_fiscale",
            "indirizzo",
            "numero_civico",
            "cap",
            "citta",
            "provincia",
            "paese",
            "email",
            "telefono",
            "codice_destinatario",
            "pec",
            "ruolo_cliente",
            "ruolo_fornitore",
            "flag1_ing_merce",
            "flag2_inventario",
            "attivo",
        )
    }
    dati.update(payload.model_dump(exclude_unset=True))
    try:
        aggiornato = soggetti_service.aggiorna_soggetto(
            user["tenant_id"], soggetto_id, dati
        )
    except FornitoreConStoricoError as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except ValueError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(error)) from error
    if not aggiornato:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Anagrafica non trovata")
    return aggiornato


@app.delete(
    "/api/v1/soggetti/{soggetto_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def disattiva_soggetto(
    soggetto_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Disattiva l'anagrafica senza cancellare lo storico documentale."""
    if not soggetti_service.disattiva_soggetto(
        user["tenant_id"], soggetto_id, utente_email=_email_audit(user)
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Anagrafica non trovata")


@app.get("/api/v1/fornitori", response_model=list[FornitoreOut])
def lista_fornitori(user: dict = Depends(auth.get_current_user)):
    """Elenco fornitori del tenant corrente."""
    fornitori = fornitori_service.lista_fornitori(user["tenant_id"])
    return [
        FornitoreOut(
            id=f.id,
            soggetto_id=f.soggetto_id,
            azienda=f.azienda,
            flag1_ing_merce=f.flag1_ing_merce,
            flag2_inventario=f.flag2_inventario,
        )
        for f in fornitori
    ]


@app.post("/api/v1/fornitori", response_model=FornitoreOut, status_code=status.HTTP_201_CREATED)
def crea_fornitore(
    payload: FornitoreCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Crea un nuovo fornitore nel tenant corrente."""
    nuovo = fornitori_service.crea_fornitore(
        payload.azienda,
        payload.flag1_ing_merce,
        payload.flag2_inventario,
        user["tenant_id"],
    )
    return FornitoreOut(
        id=nuovo.id,
        soggetto_id=nuovo.soggetto_id,
        azienda=nuovo.azienda,
        flag1_ing_merce=nuovo.flag1_ing_merce,
        flag2_inventario=nuovo.flag2_inventario,
    )


@app.put("/api/v1/fornitori/{fornitore_id}", response_model=FornitoreOut)
def aggiorna_fornitore(
    fornitore_id: int,
    payload: FornitoreUpdate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna un fornitore esistente del tenant corrente."""
    fornitore = fornitori_service.trova_fornitore(fornitore_id, user["tenant_id"])
    if not fornitore:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Fornitore non trovato")

    fornitori_service.aggiorna_fornitore(
        fornitore,
        azienda=payload.azienda,
        flag1_ing_merce=payload.flag1_ing_merce,
        flag2_inventario=payload.flag2_inventario,
        tenant_id=user["tenant_id"],
    )
    return FornitoreOut(
        id=fornitore.id,
        soggetto_id=fornitore.soggetto_id,
        azienda=fornitore.azienda,
        flag1_ing_merce=fornitore.flag1_ing_merce,
        flag2_inventario=fornitore.flag2_inventario,
    )


@app.delete("/api/v1/fornitori/{fornitore_id}", status_code=status.HTTP_204_NO_CONTENT)
def elimina_fornitore(
    fornitore_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Elimina un fornitore del tenant corrente."""
    fornitore = fornitori_service.trova_fornitore(fornitore_id, user["tenant_id"])
    if not fornitore:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Fornitore non trovato")
    fornitori_service.elimina_fornitore(
        fornitore, user["tenant_id"], utente_email=_email_audit(user)
    )


# ------------------------------------------------------------------------- #
#  Progressivi
# ------------------------------------------------------------------------- #

def _progressivi_tenant(tenant_id: int):
    """Restituisce il singolo record del tenant, segnalando dati ambigui."""
    records = progressivi_service.lista_progressivi(tenant_id)
    if len(records) > 1:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Sono presenti più record progressivi per questo tenant",
        )
    return records


@app.get("/api/v1/progressivi", response_model=list[ProgressiviOut])
def lista_progressivi(user: dict = Depends(auth.get_current_user)):
    """Legge i contatori del tenant corrente."""
    return [
        ProgressiviOut(prog_acq=record.prog_acq, prog_ven=record.prog_ven)
        for record in _progressivi_tenant(user["tenant_id"])
    ]


@app.post(
    "/api/v1/progressivi",
    response_model=ProgressiviOut,
    status_code=status.HTTP_201_CREATED,
)
def crea_progressivi(
    payload: ProgressiviWrite,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Inizializza i contatori del tenant corrente."""
    if _progressivi_tenant(user["tenant_id"]):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "I progressivi per questo tenant esistono già",
        )
    nuovo = progressivi_service.crea_progressivi(
        payload.prog_acq, payload.prog_ven, user["tenant_id"]
    )
    return ProgressiviOut(prog_acq=nuovo.prog_acq, prog_ven=nuovo.prog_ven)


@app.put("/api/v1/progressivi", response_model=ProgressiviOut)
def aggiorna_progressivi(
    payload: ProgressiviWrite,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Aggiorna i contatori del tenant corrente."""
    records = _progressivi_tenant(user["tenant_id"])
    if not records:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Progressivi non trovati")
    aggiornato = progressivi_service.aggiorna_progressivi(
        records[0],
        prog_acq=payload.prog_acq,
        prog_ven=payload.prog_ven,
        tenant_id=user["tenant_id"],
    )
    return ProgressiviOut(prog_acq=aggiornato.prog_acq, prog_ven=aggiornato.prog_ven)


@app.delete("/api/v1/progressivi", status_code=status.HTTP_204_NO_CONTENT)
def elimina_progressivi(user: dict = Depends(auth.require_roles("admin"))):
    """Elimina i contatori del tenant corrente."""
    records = _progressivi_tenant(user["tenant_id"])
    if not records:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Progressivi non trovati")
    progressivi_service.elimina_progressivi(
        records[0], user["tenant_id"], utente_email=_email_audit(user)
    )


# ------------------------------------------------------------------------- #
#  Ingresso merce
# ------------------------------------------------------------------------- #

@app.post("/api/v1/ingresso-merce", status_code=status.HTTP_410_GONE, include_in_schema=False)
def conferma_ingresso_merce(
    payload: IngressoMerceCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Endpoint legacy disattivato: usare il flusso tracciato."""
    raise HTTPException(
        status.HTTP_410_GONE,
        "L'endpoint legacy /api/v1/ingresso-merce è stato deprecato. "
        "Usare /api/v1/tracciabilita/ingressi per registrare l'ingresso tracciato.",
    )


@app.get("/api/v1/tracciabilita/ingressi/duplicato")
def verifica_ingresso_duplicato(
    data: date,
    fornitore_id: int = Query(..., gt=0),
    numero_ddt: str = Query(default="", max_length=40),
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Indica se data, fornitore e numero documento sono già registrati."""
    return {
        "duplicato": tracciabilita_repo.documento_ingresso_duplicato(
            user["tenant_id"], data, numero_ddt, fornitore_id
        )
    }


@app.post(
    "/api/v1/tracciabilita/ingressi",
    status_code=status.HTTP_201_CREATED,
)
def registra_ingresso_tracciato(
    payload: IngressoTracciatoCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Registra il documento d'ingresso e crea i relativi lotti tracciati."""
    try:
        return tracciabilita_repo.registra_ingresso(
            tenant_id=user["tenant_id"],
            data=payload.data,
            numero_ddt=payload.numero_ddt,
            fornitore_id=payload.fornitore_id,
            righe=payload.righe,
        )
    except FornitoreNonValido as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Fornitore non trovato, disattivato o non abilitato all'ingresso merce",
        ) from error
    except tracciabilita_repo.ArticoloNonTrovato as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Uno o più articoli non esistono o non sono attivi",
        ) from error
    except tracciabilita_repo.DocumentoIngressoDuplicato as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Esiste già un ingresso con la stessa data, lo stesso fornitore "
            "e lo stesso numero documento.",
        ) from error
    except DenominazioneBovinaNonCoerente as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error
    except tracciabilita_repo.CategoriaCarcassaNonAttiva as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error
    except Exception as error:
        riferimento = uuid.uuid4().hex
        logger.exception(
            "Errore durante il salvataggio dell'ingresso tracciato "
            "reference=%s tenant_id=%s numero_righe=%s",
            riferimento,
            user["tenant_id"],
            len(payload.righe),
        )
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            f"Errore interno durante il salvataggio dell'ingresso. "
            f"Riferimento assistenza: {riferimento}",
        ) from error


@app.get("/api/v1/tracciabilita/lotti")
def lista_lotti_tracciati(
    solo_disponibili: bool = False,
    data_dal: date | None = None,
    data_al: date | None = None,
    user: dict = Depends(auth.get_current_user),
):
    """Elenca i lotti del tenant, filtrabili per data e giacenza disponibile."""
    if data_dal is not None and data_al is not None and data_dal > data_al:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "La data iniziale non può essere successiva alla data finale.",
        )
    return tracciabilita_repo.lista_lotti(
        user["tenant_id"],
        solo_disponibili=solo_disponibili,
        data_dal=data_dal,
        data_al=data_al,
    )


@app.get("/api/v1/tracciabilita/inventario")
def riepilogo_inventario_tracciato(
    user: dict = Depends(auth.get_current_user),
):
    """Restituisce le giacenze teoriche sommate per articolo del tenant."""
    return tracciabilita_repo.riepilogo_inventario(user["tenant_id"])


@app.get("/api/v1/tracciabilita/lotti/{lotto_id}")
def dettaglio_lotto_tracciato(
    lotto_id: int,
    user: dict = Depends(auth.get_current_user),
):
    """Restituisce origine, lavorazione e movimenti del lotto."""
    dettaglio = tracciabilita_repo.dettaglio_lotto(user["tenant_id"], lotto_id)
    if dettaglio is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lotto non trovato")
    return dettaglio


@app.post("/api/v1/tracciabilita/lotti/{lotto_id}/rettifiche")
def rettifica_lotto_tracciato(
    lotto_id: int,
    payload: RettificaLottoCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Rettifica la giacenza di un lotto con un movimento tenant-scoped."""
    try:
        return tracciabilita_repo.rettifica_lotto(
            user["tenant_id"],
            lotto_id,
            payload.delta,
            payload.motivo,
            utente_email=_email_audit(user),
        )
    except tracciabilita_repo.LottoNonTrovato as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lotto non trovato") from error
    except tracciabilita_repo.GiacenzaInsufficiente as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error


@app.get("/api/v1/tracciabilita/lotti/{lotto_id}/scheda.pdf")
def scheda_lotto_tracciato(
    lotto_id: int,
    user: dict = Depends(auth.get_current_user),
):
    """Genera una scheda PDF riepilogativa del lotto e dei suoi ingressi d'origine."""
    tenant_id = user["tenant_id"]
    dettaglio = tracciabilita_repo.dettaglio_lotto(tenant_id, lotto_id)
    if dettaglio is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lotto non trovato")

    genealogia = []
    visitati = set()

    def aggiungi_lotto(lotto, livello, quantita_usata=None):
        if lotto["id"] in visitati:
            return
        visitati.add(lotto["id"])
        genealogia.append({
            "dettaglio": lotto,
            "livello": livello,
            "quantita_usata": quantita_usata,
        })
        lavorazione = lotto.get("lavorazione") or {}
        for riga_input in lavorazione.get("input", []):
            lotto_input = tracciabilita_repo.dettaglio_lotto(
                tenant_id, riga_input["lotto_id"]
            )
            if lotto_input is None:
                logger.error(
                    "Lotto input mancante nella genealogia tenant_id=%s lotto_id=%s input_id=%s",
                    tenant_id,
                    lotto["id"],
                    riga_input["lotto_id"],
                )
                raise HTTPException(
                    status.HTTP_500_INTERNAL_SERVER_ERROR,
                    "Genealogia lotto incompleta: impossibile generare la scheda.",
                )
            aggiungi_lotto(
                lotto_input,
                livello + 1,
                riga_input.get("quantita"),
            )

    aggiungi_lotto(dettaglio, 0)
    pdf = printing_service.genera_scheda_lotto_pdf(dettaglio, genealogia)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="scheda_lotto_{lotto_id}.pdf"'
        },
    )


@app.get("/api/v1/vendite/lotti-disponibili")
def lotti_disponibili_vendita(user: dict = Depends(auth.get_current_user)):
    """Elenca i lotti vendibili in ordine FEFO per il tenant corrente."""
    return vendite_service.lotti_disponibili_vendita(user["tenant_id"])


@app.get("/api/v1/vendite/ddt")
def elenco_ddt_vendita(user: dict = Depends(auth.get_current_user)):
    """Elenca i DDT persistiti del tenant per la ristampa dallo storico."""
    return vendite_service.elenco_ddt_vendita(user["tenant_id"])


@app.get("/api/v1/vendite/{vendita_id}/ddt.pdf", response_class=Response)
def genera_ddt_vendita(
    vendita_id: int,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Genera il DDT esclusivamente dai dati persistiti della vendita."""
    documento = vendite_service.dettaglio_ddt_vendita(
        user["tenant_id"], vendita_id
    )
    if documento is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Il documento di vendita non esiste nel tenant corrente",
        )
    if documento["tipo_documento"] != "DDT":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Il documento selezionato non è un DDT",
        )
    if documento["destinatario"] is None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Il DDT non ha un cliente destinatario associato",
        )
    if not documento["righe"]:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Il DDT non contiene righe di vendita",
        )
    mittente = documento["mittente"]
    if not mittente["ragione_sociale"].strip() or not (
        mittente["indirizzo"].strip() or mittente["laboratorio"].strip()
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Completa ragione sociale e sede/laboratorio OSA prima di generare il DDT.",
        )

    data_documento = documento["data_vendita"]
    if hasattr(data_documento, "strftime"):
        data_documento = data_documento.strftime("%d/%m/%Y")
    pdf = printing_service.genera_ddt_vendita_pdf(
        numero=documento["numero"],
        data=data_documento,
        mittente=mittente,
        destinatario=documento["destinatario"],
        righe=documento["righe"],
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="ddt_{documento["numero"]}.pdf"'
            )
        },
    )


@app.get("/api/v1/vendite/ricevute")
def elenco_ricevute_vendita(user: dict = Depends(auth.get_current_user)):
    """Elenca le ricevute non fiscali del tenant per la ristampa."""
    return vendite_service.elenco_ricevute_vendita(user["tenant_id"])


@app.post(
    "/api/v1/vendite/{vendita_id}/ricevuta",
    response_model=PrintJobOut,
    status_code=status.HTTP_201_CREATED,
)
def accoda_ricevuta_vendita(
    vendita_id: int,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Accoda al Local Print Agent la ricevuta letta dal documento persistito.

    Una nuova richiesta ristampa lo stesso numero e le stesse righe e non
    crea un altro documento di vendita.
    """
    documento = vendite_service.dettaglio_ddt_vendita(
        user["tenant_id"], vendita_id
    )
    if documento is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Il documento di vendita non esiste nel tenant corrente",
        )
    if documento["tipo_documento"] != "RICEVUTA":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Il documento selezionato non è una ricevuta",
        )
    if not documento["righe"]:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "La ricevuta non contiene righe di vendita",
        )

    contenuto = printing_service.contenuto_ricevuta_non_fiscale(documento)
    serialized = json.dumps(contenuto, ensure_ascii=False)
    job_id = print_repo.accoda_job(
        user["tenant_id"], None, "scontrino", serialized
    )
    return PrintJobOut(
        id=job_id,
        tenant_id=user["tenant_id"],
        tipo="scontrino",
        stato="pending",
        payload=serialized,
    )


@app.post(
    "/api/v1/vendite",
    status_code=status.HTTP_201_CREATED,
)
def crea_vendita(
    payload: VenditaCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Registra la testata del documento di vendita per il tenant corrente."""
    try:
        return vendite_service.crea_vendita(
            tenant_id=user["tenant_id"],
            data_vendita=payload.data,
            cliente_id=payload.cliente_id,
            tipo_documento=payload.tipo_documento,
        )
    except tracciabilita_repo.TenantVenditaNonTrovato as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Il tenant del documento di vendita non esiste",
        ) from error
    except tracciabilita_repo.ClienteVenditaNonValido as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Il cliente non esiste, non è attivo o non appartiene al tenant corrente",
        ) from error


@app.post(
    "/api/v1/vendite/complete",
    status_code=status.HTTP_201_CREATED,
)
def crea_vendita_completa(
    payload: VenditaCompletaCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Crea documento, righe e scarichi in un'unica transazione tenant-scoped."""
    try:
        return vendite_service.crea_vendita_completa(
            tenant_id=user["tenant_id"],
            data_vendita=payload.data,
            cliente_id=payload.cliente_id,
            tipo_documento=payload.tipo_documento,
            righe=payload.righe,
        )
    except tracciabilita_repo.TenantVenditaNonTrovato as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Il tenant del documento di vendita non esiste",
        ) from error
    except tracciabilita_repo.ClienteVenditaNonValido as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Il cliente non esiste, non è attivo o non appartiene al tenant corrente",
        ) from error
    except tracciabilita_repo.GiacenzaInsufficiente as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except tracciabilita_repo.LottoScaduto as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except tracciabilita_repo.RigaVenditaNonValida as error:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Lotto, articolo o unità di misura non coerenti nella riga di vendita",
        ) from error
    except tracciabilita_repo.PrezzoVenditaNonValido as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Il prezzo dell'articolo è cambiato o non è configurato. Aggiorna i lotti e riprova.",
        ) from error


@app.post(
    "/api/v1/vendite/{vendita_id}/righe",
    status_code=status.HTTP_201_CREATED,
)
def aggiungi_righe_vendita(
    vendita_id: int,
    payload: VenditaRigheCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Registra le righe e scarica i relativi lotti atomicamente."""
    try:
        return vendite_service.aggiungi_righe_vendita(
            tenant_id=user["tenant_id"],
            vendita_id=vendita_id,
            righe=payload.righe,
        )
    except tracciabilita_repo.VenditaNonTrovata as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Il documento di vendita non esiste nel tenant corrente",
        ) from error
    except tracciabilita_repo.RigaVenditaNonValida as error:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Lotto, articolo o unità di misura non coerenti nella riga di vendita",
        ) from error
    except tracciabilita_repo.GiacenzaInsufficiente as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except tracciabilita_repo.LottoScaduto as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except tracciabilita_repo.PrezzoVenditaNonValido as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Il prezzo dell'articolo è cambiato o non è configurato. Aggiorna i lotti e riprova.",
        ) from error


@app.post(
    "/api/v1/tracciabilita/lavorazioni",
    status_code=status.HTTP_201_CREATED,
)
def registra_lavorazione_tracciata(
    payload: LavorazioneCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Registra la trasformazione dei lotti e i prodotti ottenuti."""
    try:
        return tracciabilita_repo.registra_lavorazione(
            tenant_id=user["tenant_id"],
            data=payload.data,
            descrizione=payload.descrizione,
            operatore_id=payload.operatore_id,
            ricetta_id=payload.ricetta_id,
            input_lavorazione=payload.input,
            output=payload.output,
            scarti=payload.scarti,
        )
    except tracciabilita_repo.DipendenteNonTrovato as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "L'operatore non esiste nel tenant corrente",
        ) from error
    except tracciabilita_repo.ArticoloNonTrovato as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Uno o più articoli non esistono o non sono attivi",
        ) from error
    except tracciabilita_repo.LottoNonTrovato as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Uno o più lotti non esistono",
        ) from error
    except tracciabilita_repo.GiacenzaInsufficiente as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except tracciabilita_repo.LottoScaduto as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except tracciabilita_repo.ConfermaTmcScadutoRichiesta as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except tracciabilita_repo.ArticoloNonUtilizzabileComeInput as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error
    except tracciabilita_repo.BilancioMassaNonQuadrato as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error
    except tracciabilita_repo.RicettaNonTrovata as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "La ricetta non esiste, non è attiva o non corrisponde al prodotto",
        ) from error
    except DenominazioneBovinaNonCoerente as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error


# ------------------------------------------------------------------------- #
#  Lotti / Menu (sola lettura per ora)
# ------------------------------------------------------------------------- #

@app.get("/api/v1/lotti/aperti")
def lotti_aperti(user: dict = Depends(auth.get_current_user)):
    """Lotti aperti del tenant corrente."""
    return lotti_service.lotti_aperti(user["tenant_id"])


@app.get("/api/v1/menu", response_model=list[ListinoArticoloOut])
def menu(
    solo_disponibili: bool = Query(default=True),
    user: dict = Depends(auth.get_current_user),
):
    """Listino operativo: articoli attivi, di default solo con un lotto vendibile.

    ``solo_disponibili=false`` include anche gli articoli attivi senza giacenza.
    Il tenant arriva dal JWT. Gli articoli inattivi non compaiono.
    """
    return tracciabilita_repo.listino_operativo(
        user["tenant_id"], solo_disponibili=solo_disponibili
    )


# ------------------------------------------------------------------------- #
#  Stampa (DDT, scontrini, etichette) e barcode
# ------------------------------------------------------------------------- #

@app.post("/api/v1/ddt", response_class=Response)
def genera_ddt(
    payload: DdtCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Genera il PDF di un DDT per il tenant corrente.

    Restituisce il PDF (application/pdf). In produzione il file va salvato su
    Object Storage e il job inoltrato alla coda ``print_jobs`` per il Local
    Print Agent.
    """
    righe = [r.model_dump() for r in payload.righe]
    pdf = printing_service.genera_ddt_pdf(
        numero=payload.numero,
        data=payload.data,
        fornitore=payload.fornitore,
        righe=righe,
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="ddt_{payload.numero}.pdf"'},
    )


@app.post("/api/v1/scontrino", response_class=Response)
def genera_scontrino(
    payload: ScontrinoCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Genera lo scontrino termico (ESC/POS) per il tenant corrente."""
    righe = [r.model_dump() for r in payload.righe]
    escpos = printing_service.genera_scontrino_escpos(
        testata=payload.testata,
        righe=righe,
        totale=payload.totale,
        iva=payload.iva,
    )
    return Response(
        content=escpos,
        media_type="application/octet-stream",
        headers={"Content-Disposition": 'attachment; filename="scontrino.bin"'},
    )


def _dati_etichetta(payload: EtichettaCreate, user: dict):
    """Risolvi i dati dell'etichetta usando il lotto del tenant corrente."""
    override_ingredienti = "ingredienti" in payload.model_fields_set
    override_allergeni = "allergeni" in payload.model_fields_set
    if user.get("ruolo") != "admin" and (
        override_ingredienti or override_allergeni
    ):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Solo un admin può modificare ingredienti o allergeni dell'etichetta.",
        )

    lotto_dati = None
    osa = ""
    prezzo_kg = payload.prezzo_kg
    peso = str(payload.peso) if payload.peso is not None else ""
    allergeni = payload.allergeni or []
    ingredienti = payload.ingredienti or ""
    conservazione = payload.conservazione
    if payload.lotto_id is not None:
        lotto_dati = tracciabilita_repo.dettaglio_lotto(user["tenant_id"], payload.lotto_id)
        if lotto_dati is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Lotto non trovato")
        profilo_osa = tenant_repo.dati_osa(user["tenant_id"])
        if not profilo_osa or not profilo_osa["ragione_sociale"].strip() or not (
            profilo_osa["indirizzo"].strip() or profilo_osa["laboratorio"].strip()
        ):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "Completa ragione sociale e sede/laboratorio OSA prima di generare l'etichetta.",
            )
        osa = "\n".join(
            valore for valore in (
                profilo_osa["ragione_sociale"],
                profilo_osa["indirizzo"],
                profilo_osa["laboratorio"],
                f"P.IVA {profilo_osa['partita_iva']}" if profilo_osa["partita_iva"] else "",
            ) if valore
        )
        prezzo_articolo = lotto_dati.get("prezzo_unitario")
        prezzo_kg = (
            f"{prezzo_articolo} €/kg"
            if prezzo_articolo is not None and lotto_dati["unita_misura"] == "kg"
            else f"{prezzo_articolo} €/{lotto_dati['unita_misura']}"
            if prezzo_articolo is not None
            else ""
        )
        if payload.peso is not None:
            peso = f"{payload.peso} {lotto_dati['unita_misura']}"
        scadenza_valore = lotto_dati.get("data_scadenza") or lotto_dati.get("data_tmc")
        tipo_data = "SCADENZA" if lotto_dati.get("data_scadenza") else "TMC"
        scadenza = (
            f"{tipo_data}: {scadenza_valore}" if scadenza_valore else ""
        )
        codice = lotto_dati["codice_lotto"]
        lotto = lotto_dati["codice_lotto"]
        prodotto = lotto_dati["articolo"]
        plu = str(lotto_dati["articolo_id"])
        origine = lotto_dati.get("origine") or ""
        if lotto_dati.get("denominazione_vendita"):
            prodotto = lotto_dati.get("nome_vendita") or prodotto
        indicazione_eta = lotto_dati.get("indicazione_eta") or ""
        codice_riferimento = lotto_dati.get("codice_riferimento") or ""
        bollo_macello = lotto_dati.get("bollo_macello") or ""
        paese_sezionamento = lotto_dati.get("paese_sezionamento") or ""
        bollo_sezionamento = lotto_dati.get("bollo_sezionamento") or ""
        dati_etichetta = lotto_dati.get("dati_etichetta") or {}
        if not override_ingredienti:
            ingredienti = dati_etichetta.get("ingredienti", "")
        if not override_allergeni:
            allergeni = dati_etichetta.get("allergeni", [])
        if not conservazione:
            conservazione = dati_etichetta.get("conservazione", "")
    else:
        plu = payload.plu
        prodotto = payload.prodotto
        codice = payload.codice
        lotto = payload.lotto
        scadenza = payload.scadenza
        origine = payload.origine
        indicazione_eta = ""
        codice_riferimento = ""
        bollo_macello = ""
        paese_sezionamento = ""
        bollo_sezionamento = ""

    return {
        "plu": plu,
        "prodotto": prodotto,
        "prezzo_kg": prezzo_kg,
        "ingredienti": ingredienti,
        "codice": codice,
        "lotto": lotto,
        "scadenza": scadenza,
        "origine": origine,
        "indicazione_eta": indicazione_eta,
        "codice_riferimento": codice_riferimento,
        "bollo_macello": bollo_macello,
        "paese_sezionamento": paese_sezionamento,
        "bollo_sezionamento": bollo_sezionamento,
        "allergeni": allergeni,
        "conservazione": conservazione,
        "osa": osa,
        "peso": peso,
    }


@app.post("/api/v1/etichetta", response_class=Response)
def genera_etichetta(
    payload: EtichettaCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Genera il PDF di un'etichetta DYMO dal lotto o da dati manuali."""
    dati = _dati_etichetta(payload, user)
    pdf = printing_service.genera_etichetta_dymo_pdf(**dati)
    file_name = str(dati["lotto"] or dati["plu"] or "etichetta").replace("/", "_")
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="etichetta_{file_name}.pdf"'},
    )


@app.post(
    "/api/v1/etichetta/stampa",
    response_model=PrintJobOut,
    status_code=status.HTTP_201_CREATED,
)
def accoda_etichetta(
    payload: EtichettaCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Accoda per l'agent locale l'etichetta generata dai dati del lotto."""
    dati = _dati_etichetta(payload, user)
    serialized = json.dumps(dati, ensure_ascii=False)
    job_id = print_repo.accoda_job(
        user["tenant_id"], None, "etichetta", serialized
    )
    return PrintJobOut(
        id=job_id,
        tenant_id=user["tenant_id"],
        tipo="etichetta",
        stato="pending",
        payload=serialized,
    )


@app.get("/api/v1/articoli/ean/{codice}")
@app.get("/api/v1/prodotti/ean/{codice}", include_in_schema=False)
def cerca_articolo_ean(
    codice: str,
    user: dict = Depends(auth.get_current_user),
):
    """Lookup di un articolo tramite EAN o codice articolo."""
    prodotto = barcode_service.lookup_prodotto(codice, user["tenant_id"])
    if not prodotto:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Prodotto non trovato")
    return prodotto


# ------------------------------------------------------------------------- #
#  Coda di stampa (print_jobs) e dispositivi
# ------------------------------------------------------------------------- #

@app.get("/api/v1/dispositivi/{dispositivo_id}")
def dettaglio_dispositivo(
    dispositivo_id: int,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Restituisce un dispositivo del tenant senza il token dell'agent."""
    dispositivo = print_repo.trova_dispositivo(user["tenant_id"], dispositivo_id)
    if dispositivo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dispositivo non trovato")
    return dispositivo


@app.post("/api/v1/dispositivi", status_code=status.HTTP_201_CREATED)
def registra_dispositivo(
    payload: DispositivoCreate,
    user: dict = Depends(auth.require_roles("admin")),
):
    """Registra un Local Print Agent per il tenant corrente (solo admin).

    Genera un token univoco per il dispositivo: l'agent lo usera' per
    autenticarsi e prelevare i job dalla coda.
    """
    import secrets
    token = secrets.token_urlsafe(32)
    dispositivo_id = print_repo.registra_dispositivo(
        user["tenant_id"],
        payload.nome,
        token,
        payload.stampante_dymo,
        payload.stampante_termica,
    )
    return {
        "id": dispositivo_id,
        "nome": payload.nome,
        "token": token,
        "stampante_dymo": payload.stampante_dymo,
        "stampante_termica": payload.stampante_termica,
    }


@app.post("/api/v1/print-jobs", response_model=PrintJobOut, status_code=status.HTTP_201_CREATED)
def accoda_stampa(
    payload: PrintJobCreate,
    user: dict = Depends(auth.require_roles("admin", "operatore")),
):
    """Accoda un job di stampa per il tenant corrente.

    Il payload e' il contenuto del documento (JSON/PDF url/ESC-POS) che il
    Local Print Agent andra' a stampare sull'hardware locale.
    """
    job_id = print_repo.accoda_job(
        user["tenant_id"], None, payload.tipo, payload.payload
    )
    return PrintJobOut(
        id=job_id,
        tenant_id=user["tenant_id"],
        tipo=payload.tipo,
        stato="pending",
        payload=payload.payload,
    )


@app.get("/api/v1/print-jobs", response_model=list[PrintJobOut])
def elenca_stampe(
    stato: str | None = None,
    user: dict = Depends(auth.get_current_user),
):
    """Elenco dei job di stampa del tenant corrente (opzionale filtro stato)."""
    jobs = print_repo.elenca_job(user["tenant_id"], stato=stato)
    return [PrintJobOut(**j) for j in jobs]


@app.get("/api/v1/print-jobs/{job_id}", status_code=status.HTTP_200_OK)
def stato_job(
    job_id: int,
    user: dict = Depends(auth.get_current_user),
):
    """Stato di un singolo job di stampa del tenant corrente."""
    jobs = print_repo.elenca_job(user["tenant_id"])
    job = next((j for j in jobs if j["id"] == job_id), None)
    if not job:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job non trovato")
    return job


# ------------------------------------------------------------------------- #
#  Endpoint per il Local Print Agent (autenticazione via token dispositivo)
# ------------------------------------------------------------------------- #

@app.get("/agent/next-job")
def agent_next_job(token: str):
    """L'agent preleva il prossimo job 'pending' (autenticato via token).

    Il token identifica il dispositivo di stampa registrato. Se il dispositivo
    non esiste, risponde 401.
    """
    dispositivo = print_repo.trova_dispositivo_by_token(token)
    if not dispositivo:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token dispositivo non valido")

    print_repo.aggiorna_heartbeat(dispositivo["id"], dispositivo["tenant_id"])
    job = print_repo.prendi_prossimo_job(dispositivo["id"], dispositivo["tenant_id"])
    if not job:
        return {"job": None}
    job["stampante_dymo"] = dispositivo["stampante_dymo"]
    return {"job": job}


@app.post("/agent/{job_id}/done")
def agent_job_done(
    job_id: int,
    token: str,
):
    """L'agent segnala che un job e' stato stampato (stato 'done')."""
    dispositivo = print_repo.trova_dispositivo_by_token(token)
    if not dispositivo:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token dispositivo non valido")

    if not print_repo.aggiorna_stato_job(job_id, "done", dispositivo["tenant_id"]):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job non trovato")
    return {"ok": True}


@app.post("/agent/{job_id}/error")
def agent_job_error(
    job_id: int,
    token: str,
    detail: str = "",
):
    """L'agent segnala un errore di stampa per un job."""
    dispositivo = print_repo.trova_dispositivo_by_token(token)
    if not dispositivo:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token dispositivo non valido")

    if not print_repo.aggiorna_stato_job(job_id, "error", dispositivo["tenant_id"]):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job non trovato")
    return {"ok": True, "detail": detail}


@app.get("/health")
def health():
    """Health check per monitoraggio e load balancer. Verifica il database."""
    codice, corpo = osservabilita.esito_salute()
    if codice == status.HTTP_200_OK:
        return corpo
    return JSONResponse(status_code=codice, content=corpo)
