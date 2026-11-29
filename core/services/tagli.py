"""Servizio Tagli: business logic per la gestione dei tagli (residuo desktop)."""

from core import Taglio
from core.repositories import tagli as repo


def lista_tagli(tenant_id=None):
    """Restituisce tutti i tagli (oggetti ``Taglio``)."""
    return repo.fetch_all(tenant_id)


def trova_taglio(taglio_id, tenant_id=None):
    """Cerca un taglio per ID (opzionalmente scoped al tenant)."""
    return repo.find_by_id(taglio_id, tenant_id)


def crea_taglio(taglio, tenant_id=None):
    """Crea e salva un nuovo taglio."""
    nuovo = Taglio(taglio=taglio)
    return repo.insert(nuovo, tenant_id)


def aggiorna_taglio(taglio_obj, nome=None, tenant_id=None):
    """Aggiorna i campi di un taglio esistente e lo salva."""
    if nome is not None:
        taglio_obj.taglio = nome
    return repo.save(taglio_obj, tenant_id)


def elimina_taglio(taglio_obj, tenant_id=None):
    """Elimina un taglio dal database."""
    repo.delete(taglio_obj, tenant_id)