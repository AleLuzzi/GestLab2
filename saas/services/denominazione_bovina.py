"""Denominazione di vendita delle carni bovine e testo di tracciabilità.

La lettera di carcassa arriva dal documento del macello. L'età non si
digita: fino a 8 mesi compiuti è V, da più di 8 a 12 mesi compiuti è Z,
oltre i 12 mesi è bovino adulto (lettere A, B, C, D, E).
"""

from datetime import date, datetime

CATEGORIE_VITELLO = frozenset({"V"})
CATEGORIE_ADULTO = frozenset({"A", "B", "C", "D", "E"})
CATEGORIE_CARCASSA = CATEGORIE_VITELLO | frozenset({"Z"}) | CATEGORIE_ADULTO
CATEGORIE_ARTICOLO_BOVINE = frozenset({"Vitello", "Bovino"})
CATEGORIE_CARNE = frozenset({"Vitello", "Bovino", "Suino", "Agnello"})
CATEGORIE_OUTPUT_BOVINO = frozenset({"Vitello", "Bovino", "Preparato"})

FRASE_VITELLO = "Età alla macellazione: fino a 8 mesi"
FRASE_VITELLONE = "Età alla macellazione: da 8 a 12 mesi"
DENOMINAZIONE_VITELLO = "Vitello"
DENOMINAZIONE_VITELLONE = "Vitellone"
DENOMINAZIONE_ADULTO = "Bovino adulto"

_LUNGHEZZA_ORIGINE = 255
_LUNGHEZZA_CODICE = 255


class DenominazioneBovinaNonCoerente(ValueError):
    """Categoria, età o tracciabilità non utilizzabili per la denominazione."""


def classifica_eta_mesi(mesi):
    """Lettera di carcassa equivalente all'età alla macellazione, in mesi compiuti.

    Otto mesi compiuti restano vitello. Dodici mesi compiuti restano vitellone.
    Oltre i dodici mesi la funzione restituisce ``ADULTO``: sul documento la
    lettera è A, B, C, D o E, e la denominazione di vendita è la stessa.
    """
    if isinstance(mesi, bool) or not isinstance(mesi, int) or mesi < 0:
        raise DenominazioneBovinaNonCoerente(
            "L'età alla macellazione non è valida."
        )
    if mesi <= 8:
        return "V"
    if mesi <= 12:
        return "Z"
    return "ADULTO"


def denominazione_da_categoria(categoria):
    """Coppia (denominazione di vendita, frase di età o None)."""
    lettera = _lettera(categoria)
    if lettera == "V":
        return DENOMINAZIONE_VITELLO, FRASE_VITELLO
    if lettera == "Z":
        return DENOMINAZIONE_VITELLONE, FRASE_VITELLONE
    if lettera in CATEGORIE_ADULTO or lettera == "ADULTO":
        return DENOMINAZIONE_ADULTO, None
    raise DenominazioneBovinaNonCoerente(
        "Categoria di carcassa non ammessa. Usare V, Z, A, B, C, D o E."
    )


def testo_origine(paese_nascita, paese_ingrasso, paese_macellazione):
    """Testo 1760/2000. Un solo Paese su tutti e tre i passaggi diventa Origine."""
    nascita = _paese_singolo(paese_nascita, "nascita")
    macellazione = _paese_singolo(paese_macellazione, "macellazione")
    ingrasso = _paesi(paese_ingrasso)
    if not ingrasso:
        raise DenominazioneBovinaNonCoerente(
            "Indicare il Paese di allevamento."
        )
    if (
        len(ingrasso) == 1
        and nascita.casefold() == ingrasso[0].casefold() == macellazione.casefold()
    ):
        testo = f"Origine: {nascita}"
    else:
        testo = (
            f"Nato in: {nascita}. Allevato in: {', '.join(ingrasso)}. "
            f"Macellato in: {macellazione}."
        )
    if len(testo) > _LUNGHEZZA_ORIGINE:
        raise DenominazioneBovinaNonCoerente(
            "Il testo di origine supera lo spazio disponibile sul lotto."
        )
    return testo, nascita, ", ".join(ingrasso), macellazione


def nome_vendita(nome_articolo, denominazione):
    """Nome in etichetta: il taglio più la denominazione, senza l'aggettivo anagrafico."""
    base = " ".join(str(nome_articolo or "").split())
    taglio = _senza_specie(base) or base
    if denominazione == DENOMINAZIONE_VITELLO:
        return f"{taglio} di vitello"
    if denominazione == DENOMINAZIONE_VITELLONE:
        return f"{taglio} di vitellone"
    if denominazione == DENOMINAZIONE_ADULTO:
        return f"{taglio} di bovino adulto"
    return base


def identita_ingresso(categoria_articolo, campi, data_documento):
    """Identità da salvare sul lotto A, oppure None se l'articolo non è bovino.

    I campi bovini inviati su suino, agnello, condimento o preparato si ignorano.
    """
    if categoria_articolo not in CATEGORIE_ARTICOLO_BOVINE:
        return None

    lettera = _lettera(getattr(campi, "categoria_bovina", None))
    denominazione, frase = denominazione_da_categoria(lettera)
    if lettera == "V" and categoria_articolo != "Vitello":
        raise DenominazioneBovinaNonCoerente(
            "La categoria V (vitello) si registra solo su un articolo Vitello."
        )
    if lettera != "V" and categoria_articolo != "Bovino":
        raise DenominazioneBovinaNonCoerente(
            "Vitellone e bovino adulto si registrano solo su un articolo Bovino."
        )

    codice = _testo(getattr(campi, "codice_riferimento", None), 255)
    bollo = _testo(getattr(campi, "bollo_macello", None), 32)
    if not codice or not bollo:
        raise DenominazioneBovinaNonCoerente(
            "Per vitello, vitellone e bovino adulto servono il codice di "
            "riferimento e il bollo del macello."
        )
    origine, nascita, ingrasso, macellazione = testo_origine(
        getattr(campi, "paese_nascita", None),
        getattr(campi, "paese_ingrasso", None),
        getattr(campi, "paese_macellazione", None),
    )
    data_macellazione = _come_data(getattr(campi, "data_macellazione", None))
    if data_macellazione is None:
        raise DenominazioneBovinaNonCoerente(
            "Indicare la data di macellazione."
        )
    documento = _come_data(data_documento)
    if documento is not None and data_macellazione > documento:
        raise DenominazioneBovinaNonCoerente(
            "La data di macellazione non può essere successiva alla data del documento."
        )
    return {
        "categoria_bovina": lettera,
        "denominazione_vendita": denominazione,
        "indicazione_eta": frase,
        "codice_riferimento": codice,
        "bollo_macello": bollo,
        "paese_nascita": nascita,
        "paese_ingrasso": ingrasso,
        "paese_macellazione": macellazione,
        "data_macellazione": data_macellazione,
        "origine": origine,
    }


def identita_ereditata(input_lotti, categorie_output):
    """Identità unica per i lotti prodotto, oppure None se nessun input è bovino tracciato."""
    bovini = [lotto for lotto in input_lotti if lotto.get("categoria_bovina")]
    if not bovini:
        return None

    if any(
        lotto.get("categoria") in CATEGORIE_CARNE and not lotto.get("categoria_bovina")
        for lotto in input_lotti
    ):
        raise DenominazioneBovinaNonCoerente(
            "Ogni carne in input deve avere la stessa denominazione di vendita. "
            "Un lotto senza categoria di carcassa non si mescola con un lotto bovino tracciato."
        )

    chiavi = {_chiave_identita(lotto) for lotto in bovini}
    if len(chiavi) != 1:
        raise DenominazioneBovinaNonCoerente(
            "I lotti bovini in input non condividono categoria di carcassa, "
            "Paesi, bollo del macello e data di macellazione."
        )

    campione = bovini[0]
    lettera = campione["categoria_bovina"]
    for categoria in categorie_output:
        if categoria == "Vitello" and lettera != "V":
            raise DenominazioneBovinaNonCoerente(
                "Un taglio di vitello si ottiene solo da carcasse di categoria V."
            )
        if categoria == "Bovino" and lettera == "V":
            raise DenominazioneBovinaNonCoerente(
                "Un taglio bovino si ottiene solo da vitellone o bovino adulto."
            )
        if categoria not in CATEGORIE_OUTPUT_BOVINO:
            raise DenominazioneBovinaNonCoerente(
                "Un lotto con denominazione bovina può diventare solo un taglio "
                "della stessa classe o un preparato."
            )

    origine, nascita, ingrasso, macellazione = testo_origine(
        campione.get("paese_nascita"),
        campione.get("paese_ingrasso"),
        campione.get("paese_macellazione"),
    )
    return {
        "categoria_bovina": lettera,
        "denominazione_vendita": campione.get("denominazione_vendita"),
        "indicazione_eta": campione.get("indicazione_eta") or None,
        "codice_riferimento": _unisci_codici(
            lotto.get("codice_riferimento") for lotto in bovini
        ),
        "bollo_macello": campione.get("bollo_macello"),
        "paese_nascita": nascita,
        "paese_ingrasso": ingrasso,
        "paese_macellazione": macellazione,
        "data_macellazione": _come_data(campione.get("data_macellazione")),
        "origine": origine,
    }


def _lettera(categoria):
    lettera = str(categoria or "").strip().upper()
    if lettera == "ADULTO":
        return lettera
    if lettera not in CATEGORIE_CARCASSA:
        raise DenominazioneBovinaNonCoerente(
            "Categoria di carcassa non ammessa. Usare V, Z, A, B, C, D o E."
        )
    return lettera


def _senza_specie(nome):
    suffissi = (
        " di bovino adulto",
        " di vitellone",
        " di vitello",
        " di bovino",
        " bovina",
        " bovine",
        " bovino",
    )
    ridotto = nome
    for suffisso in suffissi:
        if ridotto.casefold().endswith(suffisso):
            ridotto = ridotto[: -len(suffisso)]
            break
    return ridotto.strip()


def _paese_singolo(valore, ruolo):
    parti = _paesi(valore)
    if len(parti) != 1:
        raise DenominazioneBovinaNonCoerente(
            f"Indicare un solo Paese di {ruolo}."
        )
    return parti[0]


def _paesi(valore):
    testo = str(valore or "").replace(";", ",")
    parti = []
    visti = set()
    for parte in testo.split(","):
        nome = " ".join(parte.split())
        if not nome:
            continue
        chiave = nome.casefold()
        if chiave in visti:
            continue
        visti.add(chiave)
        parti.append(nome)
    return parti


def _testo(valore, lunghezza):
    testo = " ".join(str(valore or "").split())
    if len(testo) > lunghezza:
        raise DenominazioneBovinaNonCoerente(
            "Un campo di tracciabilità supera la lunghezza ammessa."
        )
    return testo


def _come_data(valore):
    if isinstance(valore, datetime):
        return valore.date()
    if isinstance(valore, date):
        return valore
    if isinstance(valore, str) and valore.strip():
        return date.fromisoformat(valore.strip()[:10])
    return None


def _chiave_identita(lotto):
    return (
        str(lotto.get("categoria_bovina") or "").upper(),
        str(lotto.get("bollo_macello") or "").strip(),
        str(lotto.get("paese_nascita") or "").strip().casefold(),
        str(lotto.get("paese_ingrasso") or "").strip().casefold(),
        str(lotto.get("paese_macellazione") or "").strip().casefold(),
        _come_data(lotto.get("data_macellazione")),
    )


def _unisci_codici(codici):
    visti = []
    for valore in codici:
        for parte in str(valore or "").split(","):
            codice = parte.strip()
            if codice and codice not in visti:
                visti.append(codice)
    if not visti:
        raise DenominazioneBovinaNonCoerente(
            "Manca il codice di riferimento sui lotti bovini in input."
        )
    testo = ", ".join(visti)
    if len(testo) > _LUNGHEZZA_CODICE:
        raise DenominazioneBovinaNonCoerente(
            "I codici di riferimento dei lotti in input non stanno in un unico lotto prodotto."
        )
    return testo
