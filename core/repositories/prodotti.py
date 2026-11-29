"""Repository per il lookup articoli del catalogo operativo SaaS."""

from ..db import connection


def trova_per_ean(codice, tenant_id=None):
    """Cerca un articolo tramite EAN o codice articolo.

    Args:
        codice: codice EAN/EAN-13 o codice interno dell'articolo.
        tenant_id: se valorizzato scopa la ricerca per tenant (SaaS).

    Returns:
        I dati dell'articolo trovato, oppure ``None``.
    """
    with connection() as conn:
        c = conn.cursor()
        query = (
            "SELECT a.id, a.nome, b.plu, a.codice, a.ean, "
            "a.prezzo_unitario, a.unita_misura "
            "FROM articoli a LEFT JOIN articoli_bilancia b "
            "ON b.tenant_id = a.tenant_id AND b.articolo_id = a.id "
            "WHERE a.attivo = 1 AND (a.ean = %s OR a.codice = %s)"
        )
        params = [codice, codice]
        if tenant_id is not None:
            query += " AND a.tenant_id = %s"
            params.append(tenant_id)
        query += " ORDER BY (a.ean = %s) DESC LIMIT 1"
        params.append(codice)
        c.execute(query, tuple(params))
        row = c.fetchone()
        if not row:
            return None
        return {
            "articolo_id": row[0],
            "nome": str(row[1]),
            "prodotto": str(row[1]),
            "plu": str(row[2]) if row[2] is not None else "",
            "codice": str(row[3]) if row[3] is not None else "",
            "ean": str(row[4]) if row[4] is not None else "",
            "prezzo_unitario": str(row[5]) if row[5] is not None else "",
            "prezzo_kg": str(row[5]) if row[5] is not None else "",
            "unita_misura": row[6],
        }