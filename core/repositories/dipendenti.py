"""Repository per i dipendenti.

Operazioni CRUD sul modello ``Dipendente`` usando il context manager di
``core.db`` (elimina l'uso diretto di ``db.c``/``db.conn`` nei widget).
"""

from ..audit import registra
from ..db import connection
from ..core_models import Dipendente


def _da_riga(row):
    """Costruisce il dipendente e segna se il PIN è impostato, senza esporre l'hash."""
    dipendente = Dipendente.from_row(row)
    if len(row) > 6:
        dipendente.ha_pin = bool(row[6])
    return dipendente


def fetch_all(tenant_id=None):
    """Recupera tutti i dipendenti come oggetti ``Dipendente``.

    Args:
        tenant_id: se valorizzato, filtra ``WHERE tenant_id = %s``
            (multi-tenancy SaaS). ``None`` = nessun filtro (UI desktop).
    """
    with connection() as conn:
        c = conn.cursor()
        if tenant_id is not None:
            c.execute(
                "SELECT d.id, d.nome, d.email, d.reparto, r.reparto, d.cognome, "
                "(d.pin_hash IS NOT NULL) "
                "FROM dipendenti d "
                "LEFT JOIN reparti r ON d.reparto = r.ID "
                "WHERE d.tenant_id = %s",
                (tenant_id,),
            )
            return [_da_riga(row) for row in c.fetchall()]
        return Dipendente.fetch_all(c)


def find_by_id(dipendente_id, tenant_id=None):
    """Cerca un dipendente tramite il suo ID (opzionalmente scoped al tenant)."""
    with connection() as conn:
        c = conn.cursor()
        if tenant_id is not None:
            c.execute(
                "SELECT d.id, d.nome, d.email, d.reparto, r.reparto, d.cognome, "
                "(d.pin_hash IS NOT NULL) "
                "FROM dipendenti d "
                "LEFT JOIN reparti r ON d.reparto = r.ID "
                "WHERE d.id = %s AND d.tenant_id = %s",
                (dipendente_id, tenant_id),
            )
            row = c.fetchone()
            return _da_riga(row) if row else None
        return Dipendente.find_by_id(c, dipendente_id)


def insert(value, tenant_id=None):
    """Inserisce un ``Dipendente`` (o un dict) nel database."""
    if not isinstance(value, Dipendente):
        value = Dipendente(**value)
    with connection() as conn:
        c = conn.cursor()
        if tenant_id is not None:
            c.execute(
                "INSERT INTO dipendenti (nome, email, reparto, cognome, tenant_id) "
                "VALUES (%s, %s, %s, %s, %s)",
                (value.nome, value.email, value.reparto, value.cognome, tenant_id),
            )
            if hasattr(c, "lastrowid") and c.lastrowid:
                value.id = c.lastrowid
            conn.commit()
            return value
        value.insert(c, conn)
        return value


def save(value, tenant_id=None):
    """Aggiorna un ``Dipendente`` (deve avere ``id``)."""
    with connection() as conn:
        c = conn.cursor()
        if tenant_id is not None:
            c.execute(
                "UPDATE dipendenti SET nome = %s, email = %s, reparto = %s, cognome = %s "
                "WHERE id = %s AND tenant_id = %s",
                (value.nome, value.email, value.reparto, value.cognome, value.id, tenant_id),
            )
            conn.commit()
            return value
        value.save(c, conn)
        return value


def imposta_pin(dipendente_id, tenant_id, pin_hash):
    """Salva o cancella l'hash del PIN. Il PIN in chiaro non viene memorizzato."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE dipendenti SET pin_hash = %s WHERE id = %s AND tenant_id = %s",
            (pin_hash, dipendente_id, tenant_id),
        )
        aggiornato = cursor.rowcount > 0
        conn.commit()
        return aggiornato


def elenca_con_pin(tenant_id):
    """Operatori del banco: solo chi ha un PIN, senza hash né email."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, nome, cognome FROM dipendenti "
            "WHERE tenant_id = %s AND pin_hash IS NOT NULL "
            "ORDER BY cognome, nome, id",
            (tenant_id,),
        )
        return [
            {"id": row[0], "nome": row[1] or "", "cognome": row[2] or ""}
            for row in cursor.fetchall()
        ]


def trova_pin(dipendente_id, tenant_id):
    """Dati necessari a verificare il PIN di un dipendente del tenant."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, nome, cognome, pin_hash FROM dipendenti "
            "WHERE id = %s AND tenant_id = %s",
            (dipendente_id, tenant_id),
        )
        row = cursor.fetchone()
        if not row:
            return None
        return {
            "id": row[0],
            "nome": row[1] or "",
            "cognome": row[2] or "",
            "pin_hash": row[3],
        }


def delete(value, tenant_id=None, utente_email=None):
    """Elimina un ``Dipendente`` dal database."""
    with connection() as conn:
        c = conn.cursor()
        if tenant_id is not None:
            try:
                c.execute(
                    "DELETE FROM dipendenti WHERE id = %s AND tenant_id = %s",
                    (value.id, tenant_id),
                )
                if c.rowcount and utente_email:
                    registra(
                        c, tenant_id, utente_email, "CANCELLAZIONE", "dipendenti", value.id
                    )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            return
        value.delete(c, conn)
