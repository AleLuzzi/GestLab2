"""Anagrafica categorie articoli, una per tenant."""

import mysql.connector

from core.db import connection


class CategoriaDuplicata(Exception):
    """Nel tenant esiste già una categoria con lo stesso nome."""


class CategoriaInUso(Exception):
    """Un articolo referenzia la categoria: il vincolo ON DELETE RESTRICT la protegge."""


def lista_categorie(tenant_id):
    """Elenco delle categorie del tenant, ordinato per nome."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, nome FROM categorie WHERE tenant_id = %s ORDER BY nome",
            (tenant_id,),
        )
        return [{"id": row[0], "nome": row[1]} for row in cursor.fetchall()]


def trova_categoria(tenant_id, categoria_id):
    """Categoria del tenant, oppure None se l'id appartiene a un altro tenant."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, nome FROM categorie WHERE tenant_id = %s AND id = %s",
            (tenant_id, categoria_id),
        )
        row = cursor.fetchone()
    if not row:
        return None
    return {"id": row[0], "nome": row[1]}


def crea_categoria(tenant_id, nome):
    """Inserisce una categoria. Un nome già usato nel tenant è un errore di dominio."""
    with connection() as conn:
        cursor = conn.cursor()
        try:
            cursor.execute(
                "INSERT INTO categorie (tenant_id, nome) VALUES (%s, %s)",
                (tenant_id, nome),
            )
            conn.commit()
        except mysql.connector.IntegrityError as exc:
            conn.rollback()
            if getattr(exc, "errno", None) == 1062:
                raise CategoriaDuplicata(
                    "Esiste già una categoria con questo nome."
                ) from exc
            raise
        return {"id": cursor.lastrowid, "nome": nome}


def aggiorna_categoria(tenant_id, categoria_id, nome):
    """Rinomina una categoria del tenant. None lascia il nome invariato."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, nome FROM categorie WHERE tenant_id = %s AND id = %s",
            (tenant_id, categoria_id),
        )
        row = cursor.fetchone()
        if not row:
            return None
        if nome is None:
            return {"id": row[0], "nome": row[1]}
        try:
            cursor.execute(
                "UPDATE categorie SET nome = %s WHERE tenant_id = %s AND id = %s",
                (nome, tenant_id, categoria_id),
            )
            conn.commit()
        except mysql.connector.IntegrityError as exc:
            conn.rollback()
            if getattr(exc, "errno", None) == 1062:
                raise CategoriaDuplicata(
                    "Esiste già una categoria con questo nome."
                ) from exc
            raise
        return {"id": categoria_id, "nome": nome}


def elimina_categoria(tenant_id, categoria_id):
    """Elimina la categoria del tenant. False se l'id non appartiene al tenant."""
    with connection() as conn:
        cursor = conn.cursor()
        try:
            cursor.execute(
                "DELETE FROM categorie WHERE tenant_id = %s AND id = %s",
                (tenant_id, categoria_id),
            )
            eliminata = cursor.rowcount > 0
            conn.commit()
            return eliminata
        except mysql.connector.IntegrityError as exc:
            conn.rollback()
            if getattr(exc, "errno", None) == 1451:
                raise CategoriaInUso(
                    "La categoria è usata da un articolo e non può essere eliminata."
                ) from exc
            raise
        except Exception:
            conn.rollback()
            raise
