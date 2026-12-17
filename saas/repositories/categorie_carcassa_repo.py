"""Anagrafica delle categorie di carcassa ufficiali, una per tenant.

Le lettere ammesse restano V, Z, A, B, C, D ed E. L'etichetta si può
personalizzare e il flag ``attivo`` decide se la lettera compare in ingresso.
"""

import mysql.connector

from core.db import connection


CATALOGO = (
    ("V", "Vitello (fino a 8 mesi)", "Vitello"),
    ("Z", "Vitellone (da 8 a 12 mesi)", "Bovino"),
    ("A", "Maschio non castrato (12-24 mesi)", "Bovino"),
    ("B", "Maschio non castrato (da 24 mesi)", "Bovino"),
    ("C", "Maschio castrato (da 12 mesi)", "Bovino"),
    ("D", "Femmina che ha già figliato", "Bovino"),
    ("E", "Altra femmina (da 12 mesi)", "Bovino"),
)
_PER_CODICE = {codice: (etichetta, articolo) for codice, etichetta, articolo in CATALOGO}
ORDINE_SQL = "FIELD(`codice`, 'V', 'Z', 'A', 'B', 'C', 'D', 'E')"


class CategoriaCarcassaDuplicata(Exception):
    """Nel tenant esiste già la stessa lettera di carcassa."""


class CodiceCarcassaNonAmmesso(Exception):
    """La lettera non appartiene al catalogo ufficiale."""


def _riga(row):
    return {
        "id": row[0],
        "codice": str(row[1]).strip(),
        "etichetta": row[2],
        "categoria_articolo": row[3],
        "attivo": bool(row[4]),
    }


def lista_categorie_carcassa(tenant_id):
    """Elenco del tenant, nell'ordine operativo V, Z, A–E, anche se disattivate."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, codice, etichetta, categoria_articolo, attivo "
            "FROM categorie_carcassa "
            f"WHERE tenant_id = %s ORDER BY {ORDINE_SQL}",
            (tenant_id,),
        )
        return [_riga(row) for row in cursor.fetchall()]


def crea_categoria_carcassa(tenant_id, codice, etichetta):
    """Inserisce una lettera ufficiale mancante. La specie articolo è quella del catalogo."""
    voce = _PER_CODICE.get(codice)
    if voce is None:
        raise CodiceCarcassaNonAmmesso(
            "Categoria di carcassa non ammessa. Usare V, Z, A, B, C, D o E."
        )
    _etichetta_catalogo, categoria_articolo = voce
    with connection() as conn:
        cursor = conn.cursor()
        try:
            cursor.execute(
                "INSERT INTO categorie_carcassa "
                "(tenant_id, codice, etichetta, categoria_articolo) "
                "VALUES (%s, %s, %s, %s)",
                (tenant_id, codice, etichetta, categoria_articolo),
            )
            conn.commit()
        except mysql.connector.IntegrityError as exc:
            conn.rollback()
            if getattr(exc, "errno", None) == 1062:
                raise CategoriaCarcassaDuplicata(
                    "Questa categoria di carcassa è già presente."
                ) from exc
            raise
        return {
            "id": cursor.lastrowid,
            "codice": codice,
            "etichetta": etichetta,
            "categoria_articolo": categoria_articolo,
            "attivo": True,
        }


def aggiorna_categoria_carcassa(tenant_id, categoria_id, etichetta, attivo):
    """Cambia etichetta o flag. None lascia il campo invariato. Il codice non si rinomina."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, codice, etichetta, categoria_articolo, attivo "
            "FROM categorie_carcassa WHERE tenant_id = %s AND id = %s",
            (tenant_id, categoria_id),
        )
        row = cursor.fetchone()
        if not row:
            return None
        attuale = _riga(row)
        if etichetta is None and attivo is None:
            return attuale
        nuova_etichetta = attuale["etichetta"] if etichetta is None else etichetta
        nuovo_attivo = attuale["attivo"] if attivo is None else bool(attivo)
        cursor.execute(
            "UPDATE categorie_carcassa SET etichetta = %s, attivo = %s "
            "WHERE tenant_id = %s AND id = %s",
            (nuova_etichetta, int(nuovo_attivo), tenant_id, categoria_id),
        )
        conn.commit()
        return {
            "id": categoria_id,
            "codice": attuale["codice"],
            "etichetta": nuova_etichetta,
            "categoria_articolo": attuale["categoria_articolo"],
            "attivo": nuovo_attivo,
        }


def elimina_categoria_carcassa(tenant_id, categoria_id):
    """Elimina la lettera del tenant. False se l'id non appartiene al tenant."""
    with connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "DELETE FROM categorie_carcassa WHERE tenant_id = %s AND id = %s",
            (tenant_id, categoria_id),
        )
        eliminata = cursor.rowcount > 0
        conn.commit()
        return eliminata


def lettera_attiva(cursor, tenant_id, codice):
    """True se la lettera esiste nel tenant ed è attiva. Usa il cursore della transazione."""
    cursor.execute(
        "SELECT attivo FROM categorie_carcassa "
        "WHERE tenant_id = %s AND codice = %s",
        (tenant_id, codice),
    )
    row = cursor.fetchone()
    return row is not None and bool(row[0])
