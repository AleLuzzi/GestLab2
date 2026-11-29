"""Servizio Lotti: business logic per consultazione lotti.

Orchestra il repository ``core.repositories.lotti``.
Usato dalla UI (ingresso merce, chiudi lotto, vendita) e dal backend SaaS.
"""

from core.repositories import lotti as lotti_repo


def lotti_aperti(tenant_id=None):
    """Restituisce l'elenco dei lotti aperti (dict con number/fornit/name/peso).

    Args:
        tenant_id: se valorizzato filtra per tenant (SaaS).
    """
    return lotti_repo.lotti_aperti(tenant_id)