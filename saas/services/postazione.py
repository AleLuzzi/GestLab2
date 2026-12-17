"""Sessione del terminale di banco: elenco operatori, PIN e disconnessione.

L'account con ruolo ``terminale`` non apre il gestionale. Il PIN di un
dipendente emette una sessione ``operatore`` distinta, senza ereditare i
diritti dell'amministratore.
"""

from fastapi import HTTPException, status

from core.repositories import dipendenti as dipendenti_repo
from saas import auth
from saas.repositories import tenant_repo
from saas.services import login_guard, sessioni


def elenco_operatori(tenant_id: int) -> list[dict]:
    """Dipendenti del tenant che hanno un PIN, senza hash né contatti."""
    return dipendenti_repo.elenca_con_pin(tenant_id)


def _controlla_limite(chiave: str) -> None:
    try:
        login_guard.pin_guard.controlla(chiave, login_guard.MAX_FALLIMENTI_PIN)
    except login_guard.LimiteAccessoSuperato as exc:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Troppi tentativi. Riprova tra qualche minuto.",
            headers={"Retry-After": str(exc.secondi)},
        ) from exc


def sblocca(utente: dict, dipendente_id: int, pin: str, ip: str) -> tuple[str, str, str]:
    """Verifica il PIN e apre la sessione operatore collegata al terminale."""
    tenant_id = utente["tenant_id"]
    chiave = f"pin:{tenant_id}:{dipendente_id}"
    chiave_ip = f"pin-ip:{ip}"
    _controlla_limite(chiave)
    _controlla_limite(chiave_ip)

    record = dipendenti_repo.trova_pin(dipendente_id, tenant_id)
    if (
        not record
        or not record["pin_hash"]
        or not auth.verify_password(pin, record["pin_hash"])
    ):
        login_guard.pin_guard.registra_fallimento(chiave)
        login_guard.pin_guard.registra_fallimento(chiave_ip)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "PIN non valido")

    login_guard.pin_guard.azzera(chiave)
    nome = " ".join(
        parte for parte in (record["nome"], record["cognome"]) if parte
    )
    access, refresh = sessioni.apri_sessione(
        utente,
        ambito="operatore",
        dipendente_id=record["id"],
        nome_operatore=nome,
    )
    return access, refresh, nome


def disconnetti(tenant_id: int, password: str, refresh_token: str, ip: str) -> None:
    """Revoca la famiglia del terminale se la password è di un admin del tenant."""
    chiave = f"disconnetti:{tenant_id}:{ip}"
    _controlla_limite(chiave)
    info = auth.decode_token(refresh_token)
    if (
        info.get("type") != "refresh"
        or info.get("ruolo") != "terminale"
        or info.get("tenant_id") != tenant_id
        or not info.get("jti")
    ):
        login_guard.pin_guard.registra_fallimento(chiave)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessione del terminale non valida")

    if not _password_di_admin(tenant_id, password):
        login_guard.pin_guard.registra_fallimento(chiave)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Password amministratore non valida")

    login_guard.pin_guard.azzera(chiave)
    sessioni.chiudi_sessione(refresh_token)


def _password_di_admin(tenant_id: int, password: str) -> bool:
    for admin in tenant_repo.elenca_admin_attivi(tenant_id):
        if auth.verify_password(password, admin["password_hash"]):
            return True
    return False
