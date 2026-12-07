"""Confini di età, origine e accoppiamento articolo per la denominazione bovina."""

import unittest
from datetime import date

from saas.services.denominazione_bovina import (
    DENOMINAZIONE_ADULTO,
    DENOMINAZIONE_VITELLO,
    DENOMINAZIONE_VITELLONE,
    FRASE_VITELLO,
    FRASE_VITELLONE,
    DenominazioneBovinaNonCoerente,
    classifica_eta_mesi,
    denominazione_da_categoria,
    identita_ereditata,
    identita_ingresso,
    nome_vendita,
    origine_1337,
    testo_origine,
)


def _campi(**overrides):
    base = {
        "categoria_bovina": "V",
        "codice_riferimento": "IT 011 123456",
        "bollo_macello": "IT 001 CE",
        "paese_nascita": "Italia",
        "paese_ingrasso": "Italia",
        "paese_macellazione": "Italia",
        "data_macellazione": date(2026, 12, 1),
        "paese_sezionamento": "Italia",
        "bollo_sezionamento": "IT 002 CE",
    }
    base.update(overrides)
    return type("Campi", (), base)()


def _lotto(**overrides):
    base = {
        "categoria": "Bovino",
        "categoria_bovina": "Z",
        "denominazione_vendita": DENOMINAZIONE_VITELLONE,
        "indicazione_eta": FRASE_VITELLONE,
        "codice_riferimento": "LOTTO-1",
        "bollo_macello": "IT 001 CE",
        "paese_nascita": "Italia",
        "paese_ingrasso": "Italia",
        "paese_macellazione": "Italia",
        "data_macellazione": date(2026, 12, 1),
        "paese_sezionamento": "Italia",
        "bollo_sezionamento": "IT 002 CE",
    }
    base.update(overrides)
    return base


class DenominazioneBovinaTests(unittest.TestCase):
    def test_confini_eta_alla_macellazione(self):
        self.assertEqual(classifica_eta_mesi(8), "V")
        self.assertEqual(denominazione_da_categoria("V"), (DENOMINAZIONE_VITELLO, FRASE_VITELLO))
        self.assertEqual(classifica_eta_mesi(12), "Z")
        self.assertEqual(
            denominazione_da_categoria("Z"),
            (DENOMINAZIONE_VITELLONE, FRASE_VITELLONE),
        )
        self.assertEqual(classifica_eta_mesi(13), "ADULTO")
        for lettera in ("A", "B", "C", "D", "E"):
            self.assertEqual(
                denominazione_da_categoria(lettera),
                (DENOMINAZIONE_ADULTO, None),
            )

    def test_origine_unica_e_origine_spezzata(self):
        testo, *_ = testo_origine("Italia", "Italia, Italia", "italia")
        self.assertEqual(testo, "Origine: Italia")
        testo, *_ = testo_origine("Francia", "Germania; Spagna", "Italia")
        self.assertEqual(
            testo,
            "Nato in: Francia. Allevato in: Germania, Spagna. Macellato in: Italia.",
        )

    def test_nome_vendita_dal_taglio(self):
        self.assertEqual(nome_vendita("Carrè di vitello", DENOMINAZIONE_VITELLO), "Carrè di vitello")
        self.assertEqual(nome_vendita("Costata bovina", DENOMINAZIONE_VITELLONE), "Costata di vitellone")
        self.assertEqual(
            nome_vendita("Costata bovina", DENOMINAZIONE_ADULTO),
            "Costata di bovino adulto",
        )
        self.assertEqual(
            nome_vendita("Animelle bovine", DENOMINAZIONE_VITELLONE),
            "Animelle di vitellone",
        )

    def test_accoppiamenti_articolo_vietati_e_suino_ignorato(self):
        with self.assertRaises(DenominazioneBovinaNonCoerente):
            identita_ingresso("Bovino", _campi(categoria_bovina="V"), date(2026, 12, 3))
        with self.assertRaises(DenominazioneBovinaNonCoerente):
            identita_ingresso("Vitello", _campi(categoria_bovina="Z"), date(2026, 12, 3))
        self.assertIsNone(
            identita_ingresso(
                "Suino",
                _campi(categoria_bovina="A"),
                date(2026, 12, 3),
            )
        )

    def test_ingresso_bovino_compone_origine_e_rifiuta_data_futura(self):
        identita = identita_ingresso("Vitello", _campi(), date(2026, 12, 3))
        self.assertEqual(identita["denominazione_vendita"], DENOMINAZIONE_VITELLO)
        self.assertEqual(identita["origine"], "Origine: Italia")
        self.assertEqual(identita["indicazione_eta"], FRASE_VITELLO)
        with self.assertRaises(DenominazioneBovinaNonCoerente):
            identita_ingresso("Bovino", _campi(categoria_bovina="A"), date(2026, 11, 1))
        with self.assertRaises(DenominazioneBovinaNonCoerente):
            identita_ingresso(
                "Bovino",
                _campi(categoria_bovina="Z", codice_riferimento=""),
                date(2026, 12, 3),
            )

    def test_lavorazione_eredita_e_blocca_il_mix(self):
        ereditata = identita_ereditata(
            [
                _lotto(codice_riferimento="LOTTO-1"),
                _lotto(codice_riferimento="LOTTO-2"),
            ],
            ["Bovino"],
        )
        self.assertEqual(ereditata["denominazione_vendita"], DENOMINAZIONE_VITELLONE)
        self.assertEqual(ereditata["codice_riferimento"], "LOTTO-1, LOTTO-2")
        self.assertEqual(ereditata["origine"], "Origine: Italia")
        self.assertEqual(ereditata["bollo_sezionamento"], "IT 002 CE")

        with self.assertRaises(DenominazioneBovinaNonCoerente):
            identita_ereditata(
                [
                    _lotto(categoria="Vitello", categoria_bovina="V", denominazione_vendita=DENOMINAZIONE_VITELLO),
                    _lotto(),
                ],
                ["Preparato"],
            )
        with self.assertRaises(DenominazioneBovinaNonCoerente):
            identita_ereditata([_lotto()], ["Vitello"])
        self.assertIsNone(
            identita_ereditata(
                [_lotto(categoria="Suino", categoria_bovina=None)],
                ["Suino"],
            )
        )

    def test_sezionamento_obbligatorio_e_importazione_incompleta(self):
        with self.assertRaises(DenominazioneBovinaNonCoerente):
            identita_ingresso(
                "Bovino",
                _campi(categoria_bovina="A", bollo_sezionamento=""),
                date(2026, 12, 3),
            )
        identita = identita_ingresso(
            "Bovino",
            _campi(
                categoria_bovina="A",
                importazione_incompleta=True,
                codice_riferimento=None,
                paese_nascita=None,
                paese_ingrasso=None,
                paese_sezionamento=None,
                bollo_sezionamento=None,
                paese_macellazione="Brasile",
            ),
            date(2026, 12, 3),
        )
        self.assertEqual(identita["origine"], "Origine: non UE. Macellato in: Brasile.")
        self.assertIsNone(identita["codice_riferimento"])
        self.assertIsNone(identita["paese_sezionamento"])
        ereditata = identita_ereditata(
            [_lotto(
                codice_riferimento=None,
                paese_nascita=None,
                paese_ingrasso=None,
                paese_macellazione="Brasile",
                paese_sezionamento=None,
                bollo_sezionamento=None,
                origine="Origine: non UE. Macellato in: Brasile.",
            )],
            ["Bovino"],
        )
        self.assertEqual(ereditata["origine"], "Origine: non UE. Macellato in: Brasile.")
        self.assertIsNone(ereditata["codice_riferimento"])

    def test_origine_1337_allevato_macellato_e_origine_unica(self):
        self.assertEqual(
            origine_1337(_campi(
                lotto_fornitore="LOTTO-1",
                paese_ingrasso="più Stati membri dell'UE",
                paese_macellazione="Italia",
            )),
            "Allevato in: più Stati membri dell'UE. Macellato in: Italia.",
        )
        self.assertEqual(
            origine_1337(_campi(
                lotto_fornitore="LOTTO-1",
                paese_ingrasso="Italia",
                paese_macellazione="Italia",
                origine_unica=True,
            )),
            "Origine: Italia",
        )
        with self.assertRaises(DenominazioneBovinaNonCoerente):
            origine_1337(_campi(
                lotto_fornitore="",
                paese_ingrasso="Italia",
                paese_macellazione="Italia",
            ))
        with self.assertRaises(DenominazioneBovinaNonCoerente):
            origine_1337(_campi(
                lotto_fornitore="LOTTO-1",
                paese_ingrasso="Francia",
                paese_macellazione="Italia",
                origine_unica=True,
            ))


if __name__ == "__main__":
    unittest.main()
