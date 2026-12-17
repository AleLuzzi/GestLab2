"""Autenticazione e autorizzazione per il backend SaaS.

Gestisce hashing delle password (bcrypt), emissione/verifica dei token JWT
(access + refresh) e dipendenze FastAPI per estrarre tenant_id e ruolo dalle
richieste autenticate.
"""

import hashlib
import os
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from core.env import get_secret, is_deployed_environment

# In produzione: valori da variabili d'ambiente / Secret Manager / .env.
_DEFAULT_JWT_SECRETS = {
    "cambia-questa-secret-key",
    "change_me_in_production_please",
    "gestlab-dev-secret",
}
_DEV_JWT_SECRET = "cambia-questa-secret-key"


def _validate_jwt_secret(secret: str) -> str:
    """Blocca l'avvio in produzione o staging con chiavi di default o vuote."""
    if is_deployed_environment() and secret.strip() in _DEFAULT_JWT_SECRETS | {""}:
        raise RuntimeError(
            "JWT_SECRET di default non consentito in produzione o staging. "
            "Impostare una chiave TLS-safe via variabile d'ambiente o Secret Manager."
        )
    return secret


def resolve_jwt_secret() -> str:
    """Risolve il secret JWT e rifiuta i valori di sviluppo in produzione.

    ``JWT_SECRET`` ha priorità. ``GESTLAB_JWT_SECRET`` resta il nome storico.
    In produzione ``get_secret`` non legge ``config.ini``.
    """
    return _validate_jwt_secret(
        get_secret("JWT_SECRET", os.environ.get("GESTLAB_JWT_SECRET", _DEV_JWT_SECRET))
    )


SECRET_KEY = resolve_jwt_secret()
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.environ.get("GESTLAB_ACCESS_MIN", get_secret("JWT_ACCESS_MIN", "60")))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.environ.get("GESTLAB_REFRESH_DAYS", get_secret("JWT_REFRESH_DAYS", "7")))
TERMINALE_REFRESH_DAYS = int(os.environ.get("GESTLAB_TERMINALE_DAYS", get_secret("JWT_TERMINALE_DAYS", "30")))

_bearer = HTTPBearer(auto_error=False)


# ------------------------------------------------------------------------- #
#  Password hashing (bcrypt)
# ------------------------------------------------------------------------- #

def hash_password(password: str) -> str:
    """Restituisce l'hash bcrypt della password."""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    """Verifica una password in chiaro contro l'hash salvato."""
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def valida_password(password: str) -> None:
    """Applica la policy password di GestLab.

    La password deve avere almeno 10 caratteri, una lettera e un numero.
    Solleva ``ValueError`` con un messaggio in italiano.
    """
    if not isinstance(password, str) or len(password) < 10:
        raise ValueError("La password deve contenere almeno 10 caratteri.")
    if not any(carattere.isalpha() for carattere in password):
        raise ValueError("La password deve contenere almeno una lettera.")
    if not any(carattere.isdigit() for carattere in password):
        raise ValueError("La password deve contenere almeno un numero.")


def hash_token(token: str) -> str:
    """Restituisce l'hash SHA-256 di un token, mai il valore in chiaro."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hash_reset_token(token: str) -> str:
    """Restituisce l'hash SHA-256 del token di reset, mai il token in chiaro."""
    return hash_token(token)


# ------------------------------------------------------------------------- #
#  JWT
# ------------------------------------------------------------------------- #

def create_token(subject: str, tenant_id: int, ruolo: str,
                 token_type: str = "access",
                 expires_delta: timedelta | None = None,
                 jti: str | None = None,
                 dipendente_id: int | None = None,
                 nome_operatore: str | None = None) -> str:
    """Crea un JWT (access o refresh).

    ``jti`` identifica il refresh token persistito. L'access token resta
    stateless e non lo include. ``dipendente_id`` e ``nome_operatore``
    identificano la sessione aperta dal PIN, senza promuovere il ruolo
    dell'account terminale.
    """
    if expires_delta is None:
        expires_delta = (
            timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
            if token_type == "access"
            else timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
        )

    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(subject),
        "tenant_id": tenant_id,
        "ruolo": ruolo,
        "type": token_type,
        "iat": now,
        "exp": now + expires_delta,
    }
    if jti:
        payload["jti"] = jti
    if dipendente_id is not None:
        payload["dipendente_id"] = int(dipendente_id)
    if nome_operatore:
        payload["nome_operatore"] = nome_operatore
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    """Decodifica e valida un JWT. Solleva 401 se non valido/scaduto."""
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token scaduto")
    except jwt.InvalidTokenError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token non valido")


# ------------------------------------------------------------------------- #
#  Dipendenze FastAPI
# ------------------------------------------------------------------------- #

def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict:
    """Dipendeza FastAPI: restituisce il payload dell'utente autenticato."""
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credenziali mancanti")

    payload = decode_token(credentials.credentials)
    if payload.get("type") != "access":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token non di accesso")
    if payload.get("ruolo") == "terminale":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Questa utenza sblocca solo gli operatori del banco.",
        )

    return payload


def get_terminale(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict:
    """Accesso limitato all'account terminale: elenco, PIN e disconnessione."""
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credenziali mancanti")

    payload = decode_token(credentials.credentials)
    if payload.get("type") != "access":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token non di accesso")
    if payload.get("ruolo") != "terminale":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Operazione riservata all'account del terminale.",
        )
    return payload


def require_roles(*ruoli: str):
    """Factory di dipendenza: verifica che l'utente abbia uno dei ruoli."""

    def _checker(user: dict = Depends(get_current_user)) -> dict:
        if user.get("ruolo") not in ruoli:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Ruolo non autorizzato per questa operazione",
            )
        return user

    _checker.ruoli_ammessi = ruoli
    return _checker
