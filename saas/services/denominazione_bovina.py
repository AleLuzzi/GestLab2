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
CATEGORIE_1337 = frozenset({"Suino", "Agnello", "Capretto", "Pollame"})
CATEGORIE_CARNE = frozenset({"Vitello", "Bovino", "Suino", "Agnello"})
CATEGORIE_OUTPUT_BOVINO = frozenset({"Vitello", "Bovino", "Preparato"})
FORMULE_ALLEVAMENTO = (
    "più Stati membri dell'UE",
    "più paesi non UE",
    "più paesi UE e non UE",
)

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

    bollo = _testo(getattr(campi, "bollo_macello", None), 32)
    if not bollo:
        raise DenominazioneBovinaNonCoerente(
            "Indicare il numero di riconoscimento del macello."
        )
    macellazione = _paese_singolo(
        getattr(campi, "paese_macellazione", None), "macellazione"
    )
    data_macellazione = _data_non_successiva(
        getattr(campi, "data_macellazione", None), data_documento
    )
    if getattr(campi, "importazione_incompleta", False):
        origine = f"Origine: non UE. Macellato in: {macellazione}."
        _lunghezza_origine(origine)
        return {
            "categoria_bovina": lettera,
            "denominazione_vendita": denominazione,
            "indicazione_eta": frase,
            "codice_riferimento": None,
            "bollo_macello": bollo,
            "paese_nascita": None,
            "paese_ingrasso": None,
            "paese_macellazione": macellazione,
            "data_macellazione": data_macellazione,
            "paese_sezionamento": None,
            "bollo_sezionamento": None,
            "origine": origine,
        }

    codice = _testo(getattr(campi, "codice_riferimento", None), 255)
    if not codice:
        raise DenominazioneBovinaNonCoerente(
            "Indicare il codice di riferimento che collega la carne all'animale."
        )
    origine, nascita, ingrasso, macellazione = testo_origine(
        getattr(campi, "paese_nascita", None),
        getattr(campi, "paese_ingrasso", None),
        getattr(campi, "paese_macellazione", None),
    )
    paese_sezionamento = _paese_singolo(
        getattr(campi, "paese_sezionamento", None), "sezionamento"
    )
    bollo_sezionamento = _testo(getattr(campi, "bollo_sezionamento", None), 32)
    if not bollo_sezionamento:
        raise DenominazioneBovinaNonCoerente(
            "Indicare il numero di riconoscimento del laboratorio di sezionamento."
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
        "paese_sezionamento": paese_sezionamento,
        "bollo_sezionamento": bollo_sezionamento,
        "origine": origine,
    }


def origine_riga(categoria_articolo, campi, data_documento):
    """Identità bovina e frase di origine da salvare sul lotto di ingresso."""
    if categoria_articolo in CATEGORIE_1337:
        return None, origine_1337(campi)
    identita = identita_ingresso(categoria_articolo, campi, data_documento)
    if identita:
        return identita, identita["origine"]
    origine = getattr(campi, "origine", None)
    if isinstance(origine, str):
        origine = origine.strip() or None
    return None, origine


def origine_1337(campi):
    """Frase del regolamento 1337/2013 per suino, ovino, caprino e pollame."""
    lotto = _testo(getattr(campi, "lotto_fornitore", None), 64)
    if not lotto:
        raise DenominazioneBovinaNonCoerente(
            "Per suino, agnello, capretto e pollame serve il lotto del fornitore."
        )
    macellazione = _paese_singolo(
        getattr(campi, "paese_macellazione", None), "macellazione"
    )
    if getattr(campi, "origine_unica", False):
        allevamento = _paese_singolo(
            getattr(campi, "paese_ingrasso", None), "allevamento"
        )
        if allevamento.casefold() != macellazione.casefold():
            raise DenominazioneBovinaNonCoerente(
                "Origine si usa solo se allevamento e macellazione sono lo stesso paese."
            )
        if allevamento in FORMULE_ALLEVAMENTO:
            raise DenominazioneBovinaNonCoerente(
                "L'origine unica non si applica a una formula di allevamento."
            )
        testo = f"Origine: {allevamento}"
    else:
        allevamento = _allevamento_1337(getattr(campi, "paese_ingrasso", None))
        testo = f"Allevato in: {allevamento}. Macellato in: {macellazione}."
    _lunghezza_origine(testo)
    return testo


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
            "Paesi, bollo del macello, laboratorio di sezionamento e data di macellazione."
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

    incompleta = all(_importazione_incompleta(lotto) for lotto in bovini)
    if incompleta:
        macellazione = _paese_singolo(
            campione.get("paese_macellazione"), "macellazione"
        )
        origine = f"Origine: non UE. Macellato in: {macellazione}."
        _lunghezza_origine(origine)
        return {
            "categoria_bovina": lettera,
            "denominazione_vendita": campione.get("denominazione_vendita"),
            "indicazione_eta": campione.get("indicazione_eta") or None,
            "codice_riferimento": None,
            "bollo_macello": campione.get("bollo_macello"),
            "paese_nascita": None,
            "paese_ingrasso": None,
            "paese_macellazione": macellazione,
            "data_macellazione": _come_data(campione.get("data_macellazione")),
            "paese_sezionamento": None,
            "bollo_sezionamento": None,
            "origine": origine,
        }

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
        "paese_sezionamento": campione.get("paese_sezionamento"),
        "bollo_sezionamento": campione.get("bollo_sezionamento"),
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
        str(lotto.get("paese_sezionamento") or "").strip().casefold(),
        str(lotto.get("bollo_sezionamento") or "").strip().casefold(),
        _come_data(lotto.get("data_macellazione")),
    )


def _importazione_incompleta(lotto):
    return bool(lotto.get("categoria_bovina")) and not str(
        lotto.get("codice_riferimento") or ""
    ).strip()


def _data_non_successiva(valore, data_documento):
    data_macellazione = _come_data(valore)
    if data_macellazione is None:
        raise DenominazioneBovinaNonCoerente(
            "Indicare la data di macellazione."
        )
    documento = _come_data(data_documento)
    if documento is not None and data_macellazione > documento:
        raise DenominazioneBovinaNonCoerente(
            "La data di macellazione non può essere successiva alla data del documento."
        )
    return data_macellazione


def _lunghezza_origine(testo):
    if len(testo) > _LUNGHEZZA_ORIGINE:
        raise DenominazioneBovinaNonCoerente(
            "Il testo di origine supera lo spazio disponibile sul lotto."
        )


def _allevamento_1337(valore):
    testo = " ".join(str(valore or "").split())
    if testo in FORMULE_ALLEVAMENTO:
        return testo
    parti = _paesi(valore)
    if not parti:
        raise DenominazioneBovinaNonCoerente(
            "Indicare dove l'animale è stato allevato."
        )
    if any(parte in FORMULE_ALLEVAMENTO for parte in parti):
        raise DenominazioneBovinaNonCoerente(
            "La formula di allevamento non si unisce a un elenco di paesi."
        )
    return ", ".join(parti)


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
