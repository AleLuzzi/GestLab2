"""Service layer condiviso (framework-agnostico).

Contiene la business logic applicativa, indipendente dalla UI e dal DB.
I servizi orchestrano i repository e i modelli di ``core`` e sono riusabili
dal backend SaaS (FastAPI) e da eventuali client futuri.
"""

from . import (
    barcode,
    dipendenti,
    fornitori,
    lotti,
    printing,
    progressivi,
    reparti,
    soggetti,
    vendite,
)

__all__ = [
    "dipendenti",
    "progressivi",
    "reparti",
    "fornitori",
    "soggetti",
    "lotti",
    "vendite",
    "printing",
    "barcode",
]
