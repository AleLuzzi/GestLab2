"""Apertura, rotazione e revoca delle sessioni di refresh.

Ogni login apre una famiglia. Il rinnovo revoca il refresh presentato ed
emette il successivo della stessa famiglia. Un refresh già ruotato o revocato,
se ripresentato, chiude l'intera famiglia: la copia rubata non resta valida.
"""

import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status

from saas import auth
from saas.repositories import tenant_repo


def _scadenza_refresh(giorni=None):
    if giorni is None:
        giorni = auth.REFRESH_TOKEN_EXPIRE_DAYS
    return datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=giorni)


def _ruolo_ambito(ambito: str, utente: dict) -> str:
    """Il ruolo nel token segue l'ambito, non un aggiornamento successivo dell'account."""
    if ambito == "terminale":
        return "terminale"
    if ambito == "operatore":
        return "operatore"
    return utente["ruolo"]


def apri_sessione(
    utente: dict,
    ambito: str = "utente",
    dipendente_id: int | None = None,
    nome_operatore: str | None = None,
    giorni_refresh: int | None = None,
) -> tuple[str, str]:
    """Emette access e refresh e persiste solo l'hash del refresh."""
    if ambito not in ("utente", "terminale", "operatore"):
        raise ValueError("Ambito di sessione non valido.")
    if ambito == "operatore" and not dipendente_id:
        raise ValueError("La sessione operatore richiede un dipendente.")
    ruolo = _ruolo_ambito(ambito, utente)
    jti = secrets.token_urlsafe(32)
    tenant_repo.salva_refresh_token(
        utente["id"],
        auth.hash_token(jti),
        str(uuid.uuid4()),
        _scadenza_refresh(giorni_refresh),
        ambito,
        dipendente_id if ambito == "operatore" else None,
    )
    claims = {
        "dipendente_id": dipendente_id if ambito == "operatore" else None,
        "nome_operatore": nome_operatore if ambito == "operatore" else None,
    }
    access = auth.create_token(
        utente["email"], utente["tenant_id"], ruolo, "access", **claims
    )
    refresh = auth.create_token(
        utente["email"],
        utente["tenant_id"],
        ruolo,
        "refresh",
        jti=jti,
        **claims,
    )
    return access, refresh


def rinnova_sessione(refresh_token: str) -> tuple[str, str]:
    """Ruota il refresh e restituisce la nuova coppia.

    Un ambito ``terminale`` o ``operatore`` non eredita il ruolo attuale
    dell'account: un terminale non diventa admin se quell'utenza cambia ruolo.
    """
    info = _leggi_refresh(refresh_token)
    nuovo_jti = secrets.token_urlsafe(32)
    ambito_previsto = info.get("ruolo") if info.get("ruolo") in ("terminale", "operatore") else None
    giorni = auth.TERMINALE_REFRESH_DAYS if ambito_previsto == "terminale" else None
    esito = tenant_repo.ruota_refresh_token(
        auth.hash_token(info["jti"]),
        auth.hash_token(nuovo_jti),
        _scadenza_refresh(giorni),
    )
    if esito["stato"] != "ruotato":
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Sessione non più valida. Accedi di nuovo.",
        )
    utente = esito["utente"]
    ambito = esito.get("ambito") or "utente"
    if ambito_previsto and ambito != ambito_previsto:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Sessione non più valida. Accedi di nuovo.",
        )
    ruolo = _ruolo_ambito(ambito, utente)
    dipendente_id = esito.get("dipendente_id") if ambito == "operatore" else None
    if ambito == "operatore" and not dipendente_id:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Sessione non più valida. Accedi di nuovo.",
        )
    nome = info.get("nome_operatore") if ambito == "operatore" else None
    claims = {"dipendente_id": dipendente_id, "nome_operatore": nome}
    access = auth.create_token(
        utente["email"], utente["tenant_id"], ruolo, "access", **claims
    )
    refresh = auth.create_token(
        utente["email"],
        utente["tenant_id"],
        ruolo,
        "refresh",
        jti=nuovo_jti,
        **claims,
    )
    return access, refresh


def chiudi_sessione(refresh_token: str) -> None:
    """Revoca la famiglia del refresh presentato."""
    info = _leggi_refresh(refresh_token)
    tenant_repo.revoca_refresh_token(auth.hash_token(info["jti"]))


def _leggi_refresh(refresh_token: str) -> dict:
    info = auth.decode_token(refresh_token)
    if info.get("type") != "refresh" or not info.get("jti"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token non di refresh")
    return info
