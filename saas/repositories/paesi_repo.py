"""Anagrafica paesi di origine, allevamento e macellazione, una per tenant."""

import mysql.connector

from core.db import connection


class PaeseDuplicato(Exception):
    """Nel tenant esiste già un paese con lo stesso nome o lo stesso codice."""


def _riga(row):
    return {"id": row[0], "nome": row[1], "codice": str(row[2]).strip()}


def _errore_duplicato(exc):
    testo = str(exc)
    if "uq_paesi_tenant_codice" in testo:
        raise PaeseDuplicato("Esiste già un paese con questo codice.") from exc
    raise PaeseDuplicato("Esiste già un paese con questo nome.") from exc


def lista_paesi(tenant_id):
    """Elenco dei paesi del tenant, ordinato per nome."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, nome, codice FROM paesi "
            "WHERE tenant_id = %s ORDER BY nome",
            (tenant_id,),
        )
        return [_riga(row) for row in cursor.fetchall()]


def crea_paese(tenant_id, nome, codice):
    """Inserisce un paese. Nome o codice già usati nel tenant sono un errore."""
    with connection() as conn:
        cursor = conn.cursor()
        try:
            cursor.execute(
                "INSERT INTO paesi (tenant_id, nome, codice) VALUES (%s, %s, %s)",
                (tenant_id, nome, codice),
            )
            conn.commit()
        except mysql.connector.IntegrityError as exc:
            conn.rollback()
            if getattr(exc, "errno", None) == 1062:
                _errore_duplicato(exc)
            raise
        return {"id": cursor.lastrowid, "nome": nome, "codice": codice}


def aggiorna_paese(tenant_id, paese_id, nome, codice):
    """Rinomina un paese del tenant. None lascia il campo invariato."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, nome, codice FROM paesi "
            "WHERE tenant_id = %s AND id = %s",
            (tenant_id, paese_id),
        )
        row = cursor.fetchone()
        if not row:
            return None
        attuale = _riga(row)
        if nome is None and codice is None:
            return attuale
        nuovo_nome = attuale["nome"] if nome is None else nome
        nuovo_codice = attuale["codice"] if codice is None else codice
        try:
            cursor.execute(
                "UPDATE paesi SET nome = %s, codice = %s "
                "WHERE tenant_id = %s AND id = %s",
                (nuovo_nome, nuovo_codice, tenant_id, paese_id),
            )
            conn.commit()
        except mysql.connector.IntegrityError as exc:
            conn.rollback()
            if getattr(exc, "errno", None) == 1062:
                _errore_duplicato(exc)
            raise
        return {"id": paese_id, "nome": nuovo_nome, "codice": nuovo_codice}


def elimina_paese(tenant_id, paese_id):
    """Elimina il paese del tenant. False se l'id non appartiene al tenant."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "DELETE FROM paesi WHERE tenant_id = %s AND id = %s",
            (tenant_id, paese_id),
        )
        eliminato = cursor.rowcount > 0
        conn.commit()
        return eliminato
