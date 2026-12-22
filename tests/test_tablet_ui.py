import shutil
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class TabletUiTests(unittest.TestCase):
    def test_viewport_tastiera_e_scanner_nei_flussi_operativi(self):
        pagina = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        css = (ROOT / "web" / "app.css").read_text(encoding="utf-8")
        app = (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")
        ingresso = (ROOT / "web" / "js" / "features" / "ingresso-merce.js").read_text(encoding="utf-8")
        vendite = (ROOT / "web" / "js" / "features" / "vendite.js").read_text(encoding="utf-8")
        dashboard = (ROOT / "web" / "js" / "features" / "dashboard.js").read_text(encoding="utf-8")
        tastiera = (ROOT / "web" / "js" / "core" / "tastiera.js").read_text(encoding="utf-8")

        self.assertIn('name="viewport" content="width=device-width, initial-scale=1.0"', pagina)
        self.assertIn('id="ean-input"', pagina)
        self.assertIn('inputmode="none"', pagina)
        self.assertIn('id="btn-ean-tastiera"', pagina)
        self.assertIn("font-size: 16px;", css)
        self.assertIn("min-height: 48px;", css)
        self.assertIn(".form-card.ingresso-card,", css)
        self.assertIn(".form-card.sales-selection { max-width: none; }", css)
        compatto = css.split("@media (max-width: 1024px)", 1)[1].split("@media", 1)[0]
        self.assertIn("margin-left: 0", compatto)
        self.assertIn("position: sticky", compatto)
        navigazione = (ROOT / "web" / "js" / "core" / "navigation.js").read_text(encoding="utf-8")
        for modulo in ("dashboard.js?v=20261129-6", "ingresso-merce.js?v=20261220-7", "vendite.js?v=20261206-2"):
            self.assertIn(modulo, app)
            self.assertIn(modulo, navigazione)
        self.assertIn("initTastieraVirtuale", app)
        self.assertIn('from "../core/scanner.js?v=20261121-5"', dashboard)
        self.assertIn('from "../core/scanner.js?v=20261121-5"', ingresso)
        self.assertIn('from "../core/scanner.js?v=20261121-5"', vendite)
        self.assertIn('from "./core/scanner.js?v=20261121-5"', app)
        self.assertIn("initScanner", app)
        self.assertIn("visualViewport", tastiera)
        self.assertIn("scrollIntoView", tastiera)
        self.assertIn("--keyboard-inset", tastiera)
        for modulo in (dashboard, ingresso, vendite):
            self.assertIn("registraScanner", modulo)
        scanner = (ROOT / "web" / "js" / "core" / "scanner.js").read_text(encoding="utf-8")
        self.assertIn("const INTERVALLO_MASSIMO_MS = 45;", scanner)
        self.assertIn("const LUNGHEZZA_MINIMA = 6;", scanner)
        self.assertIn("event.preventDefault()", scanner)

    def test_lo_scanner_accetta_solo_la_raffica_hid(self):
        nodo = shutil.which("node")
        if nodo is None:
            self.skipTest("Node non disponibile per il buffer dello scanner")
        modulo = (ROOT / "web" / "js" / "core" / "scanner.js").as_uri()
        script = """
import { creaBufferScanner } from "MODULO";

function raffica(intervallo, chiusura) {
  const buffer = creaBufferScanner();
  let istante = 1000;
  for (const carattere of '8001234567890') {
    istante += intervallo;
    buffer.aggiungi(carattere, istante);
  }
  return buffer.chiudi(istante + chiusura);
}

if (raffica(10, 10) !== '8001234567890') process.exit(1);
if (raffica(200, 10) !== null) process.exit(2);

const corto = creaBufferScanner();
let istante = 1000;
for (const carattere of '12345') {
  istante += 10;
  corto.aggiungi(carattere, istante);
}
if (corto.chiudi(istante + 10) !== null) process.exit(3);

const misto = creaBufferScanner();
misto.aggiungi('A', 1000);
if (misto.aggiungi('B', 1010) !== true) process.exit(4);
if (misto.aggiungi('C', 1200) !== false) process.exit(5);
""".replace("MODULO", modulo)
        risultato = subprocess.run(
            [nodo, "--input-type=module", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            risultato.returncode,
            0,
            risultato.stderr or risultato.stdout,
        )

    def test_tastiera_quantita_in_grammi_e_incrementi(self):
        tastiera = (ROOT / "web" / "js" / "core" / "tastiera.js").read_text(encoding="utf-8")
        for atteso in ("+100 g", "+500 g", "+1 kg", "Ogni cifra è un grammo", "collegaTastieraQuantita", 'data-azione="due-zeri"', 'data-azione="tre-zeri"'):
            self.assertIn(atteso, tastiera)
        nodo = shutil.which("node")
        if nodo is None:
            self.skipTest("Node non disponibile per la tastiera quantità")
        modulo = (ROOT / "web" / "js" / "core" / "tastiera.js").as_uri()
        script = """
import { aggiungiCifra, aggiungiDueZeri, aggiungiTreZeri, cancellaCifra, formattaPesoDaGrammi, sommaUnita } from "MODULO";

let grammi = 0;
grammi = aggiungiCifra(grammi, 5);
grammi = aggiungiTreZeri(grammi);
if (grammi !== 5000 || formattaPesoDaGrammi(grammi) !== "5,000 kg") process.exit(1);
grammi = aggiungiCifra(grammi, 1);
grammi = aggiungiCifra(grammi, 2);
grammi = aggiungiCifra(grammi, 5);
grammi = aggiungiCifra(grammi, 0);
if (grammi !== 51250 || formattaPesoDaGrammi(grammi) !== "51,250 kg") process.exit(2);
grammi = sommaUnita(grammi, 100);
if (formattaPesoDaGrammi(grammi) !== "51,350 kg") process.exit(3);
grammi = sommaUnita(grammi, 500);
if (formattaPesoDaGrammi(grammi) !== "51,850 kg") process.exit(4);
grammi = sommaUnita(grammi, 1000);
if (formattaPesoDaGrammi(grammi) !== "52,850 kg") process.exit(5);
if (cancellaCifra(1250) !== 125 || formattaPesoDaGrammi(125) !== "0,125 kg") process.exit(6);
if (aggiungiCifra(999, 9, 1000) !== 999) process.exit(7);
if (aggiungiTreZeri(1000, 999999) !== 1000) process.exit(8);
if (aggiungiCifra(0, 2) !== 2 || aggiungiDueZeri(2) !== 200) process.exit(9);
if (aggiungiDueZeri(10000, 99999) !== 10000) process.exit(10);
""".replace("MODULO", modulo)
        risultato = subprocess.run(
            [nodo, "--input-type=module", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            risultato.returncode,
            0,
            risultato.stderr or risultato.stdout,
        )

    def test_tastiera_numero_documento_senza_incrementi_grammi(self):
        tastiera = (ROOT / "web" / "js" / "core" / "tastiera.js").read_text(encoding="utf-8")
        ingresso = (ROOT / "web" / "js" / "features" / "ingresso-merce.js").read_text(encoding="utf-8")
        css = (ROOT / "web" / "app.css").read_text(encoding="utf-8")
        self.assertIn('collegaTastieraTesto($("ingress-ddt"),', ingresso)
        self.assertIn("gestlab-ddt-recenti", ingresso)
        self.assertIn("sessione.modalitaTesto || sessione.modo !== \"kg\"", tastiera)
        self.assertIn(".tastiera-incrementi[hidden] { display: none; }", css)

        nodo = shutil.which("node")
        if nodo is None:
            self.skipTest("Node non disponibile per la tastiera numero documento")
        modulo = (ROOT / "web" / "js" / "core" / "tastiera.js").as_uri()
        script = """
import { aggiungiCifraTesto, cancellaCarattereTesto } from "MODULO";

let numero = "";
for (const cifra of ["0", "1", "2", "3"]) numero = aggiungiCifraTesto(numero, cifra, 4);
if (numero !== "0123") process.exit(1);
if (aggiungiCifraTesto(numero, "4", 4) !== numero) process.exit(2);
if (aggiungiCifraTesto(numero, "/", 40) !== numero) process.exit(3);
if (cancellaCarattereTesto(numero) !== "012") process.exit(4);
""".replace("MODULO", modulo)
        risultato = subprocess.run(
            [nodo, "--input-type=module", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            risultato.returncode,
            0,
            risultato.stderr or risultato.stdout,
        )


    def test_scelta_modale_griglia_fissa_e_frequenza(self):
        css = (ROOT / "web" / "app.css").read_text(encoding="utf-8")
        modulo_testo = (ROOT / "web" / "js" / "core" / "scelta-modale.js").read_text(encoding="utf-8")
        ingresso = (ROOT / "web" / "js" / "features" / "ingresso-merce.js").read_text(encoding="utf-8")
        for atteso in (
            "dialog.scelta-modale[open]",
            "overflow: hidden",
            "minmax(120px, 1fr)",
            "minmax(70px, 1fr)",
            ".scelta-annulla",
            ".scelta-conferma",
            ".scelta-pagina",
        ):
            self.assertIn(atteso, css, atteso)
        for atteso in ("ANNULLA", "< INDIETRO", "AVANTI >", "CONFERMA", "ABITUALI"):
            self.assertIn(atteso, modulo_testo, atteso)
        self.assertIn('titolo: "Fornitore"', ingresso)
        self.assertIn('titolo: carne ? "Taglio di carne"', ingresso)
        self.assertIn("multipla", modulo_testo)

        nodo = shutil.which("node")
        if nodo is None:
            self.skipTest("Node non disponibile per la griglia della modale")
        modulo = (ROOT / "web" / "js" / "core" / "scelta-modale.js").as_uri()
        script = """
import { letteraIniziale, vociDaMostrare } from "MODULO";

if (letteraIniziale("  ànca ") !== "A") process.exit(1);
if (letteraIniziale("3 Carni") !== "#") process.exit(2);

const elementi = Array.from({ length: 40 }, (_, indice) => ({
  id: String(indice + 1),
  etichetta: `Fornitore ${String.fromCharCode(65 + (indice % 26))} ${indice + 1}`,
}));
const frequenza = { "3": 9, "1": 4, "8": 7 };
const prima = vociDaMostrare(elementi, frequenza, { lettera: null, pagina: 0 });
if (prima.voci.length !== 8) process.exit(3);
if (prima.voci.slice(0, 3).map((voce) => voce.id).join(",") !== "3,8,1") process.exit(4);
if (prima.pagine !== 1) process.exit(5);

const letteraA = vociDaMostrare(elementi, {}, { lettera: "A", pagina: 0 });
if (letteraA.voci.length !== 2) process.exit(6);
if (letteraA.voci.some((voce) => letteraIniziale(voce.etichetta) !== "A")) process.exit(7);

const letteraF = vociDaMostrare(elementi, frequenza, { lettera: "F", pagina: 0 });
if (letteraF.totale < 1 || letteraF.voci.length > 12) process.exit(8);

const tanti = Array.from({ length: 30 }, (_, indice) => ({
  id: String(indice + 1),
  etichetta: `Rossi ${indice + 1}`,
}));
const pagina0 = vociDaMostrare(tanti, {}, { lettera: "R", pagina: 0 });
const pagina1 = vociDaMostrare(tanti, {}, { lettera: "R", pagina: 1 });
const pagina2 = vociDaMostrare(tanti, {}, { lettera: "R", pagina: 2 });
if (pagina0.voci.length !== 12 || pagina0.pagine !== 3 || pagina0.pagina !== 0) process.exit(9);
if (pagina1.voci.length !== 12) process.exit(10);
const visti = new Set([...pagina0.voci, ...pagina1.voci, ...pagina2.voci].map((voce) => voce.id));
if (visti.size !== 30) process.exit(11);
if (pagina2.voci.length !== 6 || pagina2.pagina !== 2) process.exit(12);
if (vociDaMostrare(tanti, {}, { lettera: "R", pagina: 9 }).pagina !== 2) process.exit(13);
""".replace("MODULO", modulo)
        risultato = subprocess.run(
            [nodo, "--input-type=module", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            risultato.returncode,
            0,
            risultato.stderr or risultato.stdout,
        )

    def test_modale_data_banco_e_calendario_ufficio(self):
        pagina = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        css = (ROOT / "web" / "app.css").read_text(encoding="utf-8")
        app = (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")
        ingresso = (ROOT / "web" / "js" / "features" / "ingresso-merce.js").read_text(encoding="utf-8")
        tracciabilita = (ROOT / "web" / "js" / "features" / "tracciabilita.js").read_text(encoding="utf-8")
        modulo_testo = (ROOT / "web" / "js" / "core" / "data-modale.js").read_text(encoding="utf-8")

        for campo in (
            "ingress-data-apri",
            "ingress-data-lotto-apri",
            "ingress-data-macellazione-apri",
            "trace-date-from-apri",
            "trace-date-to-apri",
            "trace-work-date-apri",
        ):
            self.assertIn(f'id="{campo}"', pagina, campo)
        self.assertIn('id="sales-date"', pagina)
        self.assertNotIn('id="sales-date-apri"', pagina)
        self.assertIn("initModaleData", app)
        self.assertIn('document.body.dataset.modalita === "banco"', modulo_testo)
        self.assertIn('body[data-modalita="banco"] .data-lancio', css)
        self.assertIn("collegaModaleData($(\"ingress-data\")", ingresso)
        self.assertIn("collegaModaleData($(\"trace-work-date\")", tracciabilita)
        self.assertIn("creaPulsantiTipoData", tracciabilita)
        self.assertIn("collegaDateOutput", tracciabilita)
        self.assertIn('profilo: "futuro"', tracciabilita)
        self.assertIn('body[data-modalita="banco"] .trace-tipo-data', css)
        self.assertIn('id="trace-work-recipe-apri"', pagina)
        self.assertIn('id="trace-work-target-quantity-label" hidden', pagina)
        self.assertIn('id="btn-trace-apply-recipe" class="btn ghost" type="button" hidden', pagina)
        self.assertIn("apriSceltaModale", tracciabilita)
        self.assertIn("aggiornaControlliRicetta", tracciabilita)
        self.assertIn('body[data-modalita="banco"] .ricetta-lancio', css)
        self.assertIn("ANNULLA", modulo_testo)
        self.assertIn("+30 giorni", modulo_testo)

        nodo = shutil.which("node")
        if nodo is None:
            self.skipTest("Node non disponibile per la modale data")
        modulo = (ROOT / "web" / "js" / "core" / "data-modale.js").as_uri()
        script = """
import {
  adattaGiorno,
  avanzaParte,
  formattaDataBreve,
  formattaDataItaliana,
  giorniNelMese,
  isoConOffset,
} from "MODULO";

if (giorniNelMese(2024, 2) !== 29) process.exit(1);
if (giorniNelMese(2025, 2) !== 28) process.exit(2);
if (adattaGiorno(2025, 2, 31) !== 28) process.exit(3);

const febbraio = avanzaParte({ anno: 2026, mese: 1, giorno: 31 }, "mese", 1);
if (febbraio.mese !== 2 || febbraio.giorno !== 28) process.exit(4);

const gennaio = avanzaParte({ anno: 2026, mese: 12, giorno: 15 }, "mese", 1);
if (gennaio.anno !== 2027 || gennaio.mese !== 1) process.exit(5);

if (isoConOffset(30, "2026-12-20") !== "2027-01-19") process.exit(6);
if (formattaDataBreve("2026-12-20") !== "20/12/2026") process.exit(7);

const testo = formattaDataItaliana("2026-12-20");
if (!testo.includes("20") || !testo.toLocaleLowerCase("it-IT").includes("dicembre") || !testo.includes("2026")) process.exit(8);
""".replace("MODULO", modulo)
        risultato = subprocess.run(
            [nodo, "--input-type=module", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            risultato.returncode,
            0,
            risultato.stderr or risultato.stdout,
        )

    def test_modale_lotto_banco_e_select_ufficio(self):
        css = (ROOT / "web" / "app.css").read_text(encoding="utf-8")
        app = (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")
        tracciabilita = (ROOT / "web" / "js" / "features" / "tracciabilita.js").read_text(encoding="utf-8")
        modulo_testo = (ROOT / "web" / "js" / "core" / "lotto-modale.js").read_text(encoding="utf-8")

        self.assertIn("initModaleLotto", app)
        self.assertIn("apriModaleLotto", tracciabilita)
        self.assertIn("creaLancioLotto", tracciabilita)
        self.assertIn("creaLancioArticolo", tracciabilita)
        self.assertIn("voceDaArticolo", tracciabilita)
        self.assertIn('document.body.dataset.modalita === "banco"', modulo_testo)
        self.assertIn('body[data-modalita="banco"] .lotto-lancio', css)
        self.assertIn('body[data-modalita="banco"] .articolo-lancio', css)
        self.assertIn('body[data-modalita="banco"] .trace-line select[data-field="lotto_id"]', css)
        self.assertIn('body[data-modalita="banco"] .trace-line select[data-field="articolo_id"]', css)
        self.assertIn("dialog.lotto-scelta-modale[open]", css)
        self.assertIn("grid-template-rows: repeat(6, minmax(70px, 1fr))", css)
        self.assertIn("ANNULLA", modulo_testo)
        self.assertIn("< INDIETRO", modulo_testo)
        self.assertIn("AVANTI >", modulo_testo)
        self.assertIn("Scadenza più vicina", modulo_testo)

        nodo = shutil.which("node")
        if nodo is None:
            self.skipTest("Node non disponibile per la modale lotto")
        modulo = (ROOT / "web" / "js" / "core" / "lotto-modale.js").as_uri()
        script = """
import {
  formattaQuantitaLotto,
  paginaDelLotto,
  paginaLotti,
  testoDataLotto,
  testoLancioArticolo,
  testoLancioLotto,
  tmcSuperato,
  voceDaArticolo,
} from "MODULO";

const lotti = Array.from({ length: 14 }, (_, indice) => ({
  id: indice + 1,
  codice_lotto: `L${indice + 1}`,
  articolo: "Guanciale",
  categoria: "Suino",
  quantita_disponibile: 25,
  unita_misura: "kg",
  data_tmc: "2026-11-29",
}));

if (formattaQuantitaLotto(25, "kg") !== "25 kg") process.exit(1);
if (!tmcSuperato(lotti[0], "2026-12-22")) process.exit(2);
if (tmcSuperato({ data_scadenza: "2026-11-29" }, "2026-12-22")) process.exit(3);
if (!testoDataLotto(lotti[0], "2026-12-22").includes("superato")) process.exit(4);
if (!testoLancioLotto(lotti[0], "2026-12-22").includes("L1")) process.exit(5);
if (testoLancioLotto(null) !== "Seleziona lotto") process.exit(6);

const prima = paginaLotti(lotti, 0);
if (prima.voci.length !== 12 || prima.pagine !== 2 || prima.pagina !== 0) process.exit(7);
const seconda = paginaLotti(lotti, 1);
if (seconda.voci.length !== 2 || seconda.pagina !== 1) process.exit(8);
if (paginaLotti(lotti, 9).pagina !== 1) process.exit(9);
if (paginaDelLotto(lotti, 13) !== 1) process.exit(10);
if (paginaDelLotto(lotti, 1) !== 0) process.exit(11);
const articolo = { id: 9, nome: "Bresaola", codice: "BR1", categoria: "Bovino", unita_misura: "kg" };
if (testoLancioArticolo(null) !== "Seleziona articolo") process.exit(12);
if (!testoLancioArticolo(articolo, true).includes("Bovino")) process.exit(13);
if (voceDaArticolo(articolo, false).titolo !== "Bresaola") process.exit(14);
if (voceDaArticolo(articolo, true).sottotitolo.includes("Bovino") !== true) process.exit(15);
""".replace("MODULO", modulo)
        risultato = subprocess.run(
            [nodo, "--input-type=module", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            risultato.returncode,
            0,
            risultato.stderr or risultato.stdout,
        )


if __name__ == "__main__":
    unittest.main()
