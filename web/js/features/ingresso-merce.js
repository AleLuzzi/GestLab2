import { api } from "../api/client.js";
import { $ } from "../core/dom.js";
import { registraScanner } from "../core/scanner.js?v=20261121-5";
import { alCambioTastiera, montaTastieraQwerty } from "../core/qwerty.js?v=20261207-2";
import {
  collegaTastieraQuantita,
  modoQuantita,
  unitaIntereDaValore,
} from "../core/tastiera.js?v=20261215-2";
import { testoConfermaTaglio } from "../catalogo-disegno/profilo-interazione.js";
import { apriSceltaModale } from "../core/scelta-modale.js?v=20261207-2";
import { aggiornaLanciData, collegaModaleData } from "../core/data-modale.js?v=20261220-1";
import {
  categoriaUsaProfiloDisegno,
  quartoBovinoPerCodice,
  renderArticoliConDisegno,
} from "./ingresso-articoli-disegno.js?v=20261205-2";
import {
  anteprimaBovina,
  categoriaRichiedeIdentita1337,
  categoriaRichiedeIdentitaBovina,
  denominazioneDaCategoria,
  FORMULE_ALLEVAMENTO,
  nomeVendita,
  testoImportNonUe,
  testoOrigine,
  testoOrigine1337,
} from "./denominazione-bovina.js?v=20261217-5";

const ORDINE_CARCASSA = ["V", "Z", "A", "B", "C", "D", "E"];

let fornitori = [];
let articoli = [];
let paesi = [];
let categorieCarcassa = [];
let paesiErrore = "";
let righeIngresso = [];
let categoriaSelezionata = null;
let articoliSelezionati = new Set();
let datiCaricati = false;
let caricamentoDati = null;
let prossimoIdRiga = 1;
const MOSTRA_DISEGNO_INGRESSO_KEY = "gestlab-ingresso-mostra-disegno";
const MESSAGGIO_DOCUMENTO_DUPLICATO =
  "Esiste già un ingresso con la stessa data, lo stesso fornitore e lo stesso numero documento.";
const LANCI_PAESE = [
  {
    input: "ingress-origine",
    bottone: "ingress-origine-apri",
    segnaposto: "Seleziona origine",
    titolo: "Origine",
    chiave: "paesi-origine",
    multipla: false,
  },
  {
    input: "ingress-paese-nascita",
    bottone: "ingress-paese-nascita-apri",
    segnaposto: "Seleziona paese di nascita",
    titolo: "Paese di nascita",
    chiave: "paesi-nascita",
    multipla: false,
  },
  {
    input: "ingress-paese-ingrasso",
    bottone: "ingress-paese-ingrasso-apri",
    segnaposto: "Seleziona paesi di allevamento",
    titolo: "Paesi di allevamento",
    chiave: "paesi-allevamento",
    multipla: true,
  },
  {
    input: "ingress-paese-macellazione",
    bottone: "ingress-paese-macellazione-apri",
    segnaposto: "Seleziona paese di macellazione",
    titolo: "Paese di macellazione",
    chiave: "paesi-macellazione",
    multipla: false,
  },
  {
    input: "ingress-paese-sezionamento",
    bottone: "ingress-paese-sezionamento-apri",
    segnaposto: "Seleziona paese di sezionamento",
    titolo: "Paese di sezionamento",
    chiave: "paesi-sezionamento",
    multipla: false,
  },
  {
    input: "ingress-macellato",
    bottone: "ingress-macellato-apri",
    segnaposto: "Seleziona paese di macellazione",
    titolo: "Macellato in",
    chiave: "paesi-macellazione-1337",
    multipla: false,
  },
];
const ORDINE_CATEGORIE_INGRESSO = [
  "Bovino",
  "Vitello",
  "Suino",
  "Agnello",
  "Condimento",
  "Preparato",
];
const CATEGORIE_CONTROLLO_INGRESSO = new Set(["Condimento", "Preparato"]);

function categoriaRichiedeControlloIngresso(categoria) {
  return CATEGORIE_CONTROLLO_INGRESSO.has(categoria);
}
/** @type {"anteriore"|"posteriore"} */
let quartoBovino = "anteriore";
let origineUnica = false;
let importazioneIncompleta = false;

function dataLocaleISO() {
  const oggi = new Date();
  const mese = String(oggi.getMonth() + 1).padStart(2, "0");
  const giorno = String(oggi.getDate()).padStart(2, "0");
  return `${oggi.getFullYear()}-${mese}-${giorno}`;
}

function nomeFornitoreSelezionato() {
  const select = $("ingress-fornitore");
  return select.selectedIndex > 0 ? select.options[select.selectedIndex].textContent : "-";
}

function aggiornaEtichettaFornitore() {
  const apri = $("ingress-fornitore-apri");
  if (!apri) return;
  const nome = nomeFornitoreSelezionato();
  const vuoto = nome === "-";
  apri.textContent = vuoto ? "Seleziona fornitore" : nome;
  apri.dataset.vuoto = String(vuoto);
}

async function scegliFornitore() {
  if (!fornitori.length) return;
  const scelta = await apriSceltaModale({
    titolo: "Fornitore",
    frequenzaChiave: "fornitori-ingresso",
    elementi: fornitori.map((fornitore) => ({
      id: String(fornitore.soggetto_id),
      etichetta: fornitore.azienda || `Fornitore ${fornitore.soggetto_id}`,
    })),
  });
  if (!scelta.confermata || !scelta.id) return;
  const select = $("ingress-fornitore");
  select.value = scelta.id;
  aggiornaEtichettaFornitore();
  select.dispatchEvent(new Event("change"));
  $("ingress-ddt").focus();
}

function stepIngressoAttivo() {
  const attivo = $("view-ingresso-merce")?.querySelector(".ingresso-step.active");
  return attivo ? Number(attivo.dataset.step) : 1;
}

function aggiornaContestoFiliera() {
  const nodo = $("ingress-filiera-contesto");
  if (!nodo) return;
  const nome = $("ingress-articolo-nome");
  const testo = nome?.textContent?.trim() || "";
  const vuoto = !testo || nome?.dataset.vuoto === "true";
  const quantita = $("ingress-quantita")?.value?.trim() || "";
  const unita = $("ingress-unita-etichetta")?.textContent?.trim() || "kg";
  nodo.textContent = vuoto
    ? "Nessun articolo selezionato. Torna agli articoli."
    : `${testo}${quantita ? ` · ${quantita} ${unita}` : ""}`;
}

function mostraStep(numero) {
  const pannello = $("view-ingresso-merce");
  pannello.querySelectorAll(".ingresso-step").forEach((step) => {
    const attivo = Number(step.dataset.step) === numero;
    step.hidden = !attivo;
    step.classList.toggle("active", attivo);
  });
  pannello.querySelectorAll("[data-step-indicator]").forEach((indicator) => {
    const attivo = Number(indicator.dataset.stepIndicator) === numero;
    indicator.classList.toggle("active", attivo);
    if (attivo) indicator.setAttribute("aria-current", "step");
    else indicator.removeAttribute("aria-current");
  });
  $("ingress-error").textContent = "";
  $("ingress-error").classList.remove("success");
  if (numero === 3) aggiornaContestoFiliera();
}

function aggiornaRiepilogo() {
  const data = $("ingress-data").value;
  const quantitaPerUnita = righeIngresso.reduce((totale, riga) => {
    totale.set(riga.unitaMisura, (totale.get(riga.unitaMisura) || 0) + riga.quantita);
    return totale;
  }, new Map());
  const conteggio = righeIngresso.length;

  $("summary-data").textContent = data
    ? new Date(`${data}T00:00:00`).toLocaleDateString("it-IT")
    : "-";
  $("summary-fornitore").textContent = nomeFornitoreSelezionato();
  $("summary-ddt").textContent = $("ingress-ddt").value.trim() || "-";
  $("summary-conteggio").textContent = String(conteggio);
  $("summary-quantita").textContent = quantitaPerUnita.size
    ? [...quantitaPerUnita].map(([unita, quantita]) =>
      `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 3 }).format(quantita)} ${unita}`,
    ).join(" · ")
    : "0";
  $("ingress-conteggio").textContent = `${conteggio} ${conteggio === 1 ? "articolo" : "articoli"}`;
  const etichettaRiepilogo = `Vai al riepilogo (${conteggio})`;
  $("view-ingresso-merce")?.querySelectorAll("[data-vai-riepilogo]").forEach((pulsante) => {
    pulsante.textContent = etichettaRiepilogo;
  });

  const container = $("ingress-riepilogo-righe");
  container.replaceChildren();
  if (conteggio === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "Nessun articolo aggiunto. Torna agli articoli per iniziare.";
    container.appendChild(empty);
    return;
  }

  righeIngresso.forEach((riga) => {
    const item = document.createElement("div");
    item.className = "ingresso-line";

    const description = document.createElement("div");
    description.className = "ingresso-line-description";
    const name = document.createElement("strong");
    name.textContent = riga.articolo;
    const details = document.createElement("span");
    const metadati = [
      riga.categoria,
      riga.denominazione && `Denominazione: ${riga.denominazione}`,
      riga.lottoFornitore && `Lotto fornitore: ${riga.lottoFornitore}`,
      riga.origine,
      riga.codiceRiferimento && `Riferimento: ${riga.codiceRiferimento}`,
      riga.bolloMacello && `Macello: ${riga.bolloMacello}`,
      riga.bolloSezionamento && `Sezionato in: ${riga.paeseSezionamento} ${riga.bolloSezionamento}`,
      riga.dataScadenza && `Scadenza: ${new Date(`${riga.dataScadenza}T00:00:00`).toLocaleDateString("it-IT")}`,
      riga.dataTmc && `TMC: ${new Date(`${riga.dataTmc}T00:00:00`).toLocaleDateString("it-IT")}`,
      riga.temperaturaIngresso !== null && `Temperatura: ${riga.temperaturaIngresso} °C`,
      riga.noteLotto && `Note: ${riga.noteLotto}`,
    ].filter(Boolean);
    details.textContent = metadati.join(" · ");
    description.append(name, details);

    const weight = document.createElement("strong");
    weight.className = "ingresso-line-weight";
    weight.textContent = `${new Intl.NumberFormat("it-IT", {
      maximumFractionDigits: 3,
    }).format(riga.quantita)} ${riga.unitaMisura}`;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn danger ingresso-remove-line";
    remove.textContent = "Rimuovi";
    remove.setAttribute("aria-label", `Rimuovi ${riga.articolo} dal riepilogo`);
    remove.addEventListener("click", () => {
      righeIngresso = righeIngresso.filter((itemRow) => itemRow.id !== riga.id);
      $("ingress-error").textContent = "";
      $("ingress-error").classList.remove("success");
      aggiornaRiepilogo();
    });

    item.append(description, weight, remove);
    container.appendChild(item);
  });
}

function renderFornitori() {
  const select = $("ingress-fornitore");
  select.replaceChildren();
  select.disabled = fornitori.length === 0;
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = fornitori.length ? "Seleziona fornitore" : "Nessun fornitore abilitato";
  select.appendChild(placeholder);

  fornitori.forEach((fornitore) => {
    const option = document.createElement("option");
    option.value = String(fornitore.soggetto_id);
    option.textContent = fornitore.azienda;
    select.appendChild(option);
  });

  const apri = $("ingress-fornitore-apri");
  if (!apri) return;
  apri.disabled = fornitori.length === 0;
  if (!fornitori.length) {
    apri.textContent = "Nessun fornitore abilitato";
    apri.dataset.vuoto = "true";
    return;
  }
  aggiornaEtichettaFornitore();
}

function articoliDellaCategoria() {
  if (!categoriaSelezionata) return [];
  return articoliAttivi().filter((articolo) =>
    (articolo.categoria?.trim() || "Senza categoria") === categoriaSelezionata);
}

function disegnoTagliAttivo() {
  return categoriaUsaProfiloDisegno(categoriaSelezionata)
    && Boolean($("config-ingresso-mostra-disegno")?.checked);
}

function articoliAttivi() {
  return articoli.filter((articolo) => articolo.attivo);
}

function categorieArticoli() {
  const categorie = [...new Set(articoliAttivi().map((articolo) =>
    articolo.categoria?.trim() || "Senza categoria"))];
  const dopoOrdineNoto = ORDINE_CATEGORIE_INGRESSO.length;
  return categorie.sort((a, b) => {
    const indiceA = ORDINE_CATEGORIE_INGRESSO.indexOf(a);
    const indiceB = ORDINE_CATEGORIE_INGRESSO.indexOf(b);
    const pesoA = indiceA === -1 ? dopoOrdineNoto : indiceA;
    const pesoB = indiceB === -1 ? dopoOrdineNoto : indiceB;
    if (pesoA !== pesoB) {
      return pesoA - pesoB;
    }
    return a.localeCompare(b, "it");
  });
}

function renderCategorie() {
  const container = $("ingress-categorie");
  container.replaceChildren();
  const categorie = categorieArticoli();

  if (categorie.length === 0) {
    $("ingress-articoli-feedback").textContent = "Non ci sono articoli attivi disponibili.";
    return;
  }

  categorie.forEach((categoria) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "categoria-button";
    button.textContent = categoria;
    button.setAttribute("aria-pressed", String(categoria === categoriaSelezionata));
    button.addEventListener("click", () => selezionaCategoria(categoria));
    container.appendChild(button);
  });
}

function messaggioFeedbackSelezioneArticoli() {
  if (articoliSelezionati.size === 1) {
    const id = [...articoliSelezionati][0];
    const articolo = articoliAttivi().find((item) => String(item.id) === id);
    if (articolo) {
      return testoConfermaTaglio(articolo.nome);
    }
  }
  if (categoriaSelezionata && categoriaUsaProfiloDisegno(categoriaSelezionata)) {
    return "Seleziona un taglio sul profilo o tra i pezzi fuori profilo.";
  }
  return "Seleziona un articolo da aggiungere.";
}

function cambiaQuartoBovino(quarto) {
  if (quarto === quartoBovino) {
    return;
  }
  quartoBovino = quarto;
  articoliSelezionati.clear();
  renderArticoli();
}

function toggleSelezioneArticolo(id) {
  if (articoliSelezionati.has(id)) {
    articoliSelezionati.delete(id);
  } else {
    articoliSelezionati.clear();
    articoliSelezionati.add(id);
    $("ingress-quantita").value = "";
  }
  renderArticoli();
  $("ingress-articoli-feedback").textContent = messaggioFeedbackSelezioneArticoli();
  aggiornaAnteprimaBovina();
}

function aggiornaIntestazioneArticolo() {
  const nome = $("ingress-articolo-nome");
  const unita = $("ingress-unita-etichetta");
  let testo = "";
  if (articoliSelezionati.size === 1) {
    const id = [...articoliSelezionati][0];
    const articolo = articoliAttivi().find((item) => String(item.id) === id);
    testo = articolo?.nome || "";
  }
  if (nome) {
    nome.textContent = testo || "Nessun articolo selezionato";
    nome.dataset.vuoto = String(!testo);
  }
  if (unita) unita.textContent = unitaQuantitaIngresso();
}

function renderArticoli() {
  aggiornaIntestazioneArticolo();
  const container = $("ingress-articoli");
  container.replaceChildren();
  if (!categoriaSelezionata) {
    container.className = "articoli-list";
    $("ingress-articoli-feedback").textContent = "Seleziona una categoria per vedere gli articoli.";
    return;
  }

  const disponibili = articoliDellaCategoria();
  if (disponibili.length === 0) {
    container.className = "articoli-list";
    $("ingress-articoli-feedback").textContent = "Nessun articolo attivo in questa categoria.";
    return;
  }

  if (categoriaUsaProfiloDisegno(categoriaSelezionata)) {
    if (disegnoTagliAttivo()) {
      renderArticoliConDisegno(container, {
        categoria: categoriaSelezionata,
        articoliDisponibili: disponibili,
        articoliSelezionati,
        onToggleArticolo: toggleSelezioneArticolo,
        usaDisegno: true,
        quartoBovino,
        onQuartoBovinoChange: cambiaQuartoBovino,
      });
      $("ingress-articoli-feedback").textContent = messaggioFeedbackSelezioneArticoli();
      return;
    }
  }

  container.className = "articoli-list";
  $("ingress-articoli-feedback").textContent = messaggioFeedbackSelezioneArticoli();
}

async function apriSceltaArticoli(disponibili) {
  const carne = categoriaUsaProfiloDisegno(categoriaSelezionata);
  const scelta = await apriSceltaModale({
    titolo: carne ? "Taglio di carne" : (categoriaSelezionata || "Articolo"),
    frequenzaChiave: `articoli-ingresso:${categoriaSelezionata || "altro"}`,
    elementi: disponibili.map((articolo) => ({
      id: String(articolo.id),
      etichetta: articolo.nome,
    })),
  });
  if (!scelta.confermata || !scelta.id) return;
  articoliSelezionati.clear();
  articoliSelezionati.add(scelta.id);
  $("ingress-quantita").value = "";
  renderArticoli();
  $("ingress-articoli-feedback").textContent = messaggioFeedbackSelezioneArticoli();
  aggiornaAnteprimaBovina();
  $("ingress-quantita").focus();
}

function selezionaCategoria(categoria) {
  categoriaSelezionata = categoria;
  quartoBovino = "anteriore";
  origineUnica = false;
  importazioneIncompleta = false;
  articoliSelezionati.clear();
  $("ingress-articoli-feedback").textContent = "";
  renderCategorie();
  renderArticoli();
  aggiornaCampiBovini();
  if (!disegnoTagliAttivo()) {
    const disponibili = articoliDellaCategoria();
    if (disponibili.length) apriSceltaArticoli(disponibili);
  }
}

function elementiPaesi() {
  return paesi.map((paese) => ({
    id: paese.nome,
    etichetta: `${paese.nome} · ${paese.codice}`,
  }));
}

function aggiornaLancioPaese(lancio) {
  const bottone = $(lancio.bottone);
  const input = $(lancio.input);
  if (!bottone || !input) return;
  const valore = input.value.trim();
  if (paesiErrore || paesi.length === 0) {
    bottone.disabled = true;
    bottone.dataset.vuoto = "true";
    bottone.textContent = paesiErrore || "Nessun paese configurato";
    return;
  }
  bottone.disabled = false;
  bottone.dataset.vuoto = String(!valore);
  bottone.textContent = valore || lancio.segnaposto;
}

function aggiornaLancioTesto(bottone, valore, segnaposto) {
  if (!bottone) return;
  if (paesiErrore || paesi.length === 0) {
    bottone.disabled = true;
    bottone.dataset.vuoto = "true";
    bottone.textContent = paesiErrore || "Nessun paese configurato";
    return;
  }
  bottone.disabled = false;
  bottone.dataset.vuoto = String(!valore);
  bottone.textContent = valore || segnaposto;
}

function paesiNonDisponibili() {
  return Boolean(paesiErrore) || paesi.length === 0;
}

function nomePaeseDaCodice(codice) {
  const trovato = paesi.find((paese) =>
    String(paese.codice || "").trim().toUpperCase() === codice);
  return trovato ? trovato.nome : "";
}

function aggiornaChipPaesi() {
  const bloccati = paesiNonDisponibili();
  document.querySelectorAll("[data-paese-rapido]").forEach((chip) => {
    const codice = chip.dataset.paeseRapido;
    const input = $(chip.dataset.lancio);
    if (codice === "altro") {
      chip.disabled = bloccati;
      chip.setAttribute("aria-pressed", "false");
      return;
    }
    const nome = nomePaeseDaCodice(codice);
    const valore = input?.value.trim().toLocaleLowerCase("it") || "";
    chip.disabled = bloccati || !nome;
    chip.setAttribute(
      "aria-pressed",
      String(Boolean(nome) && valore === nome.toLocaleLowerCase("it")),
    );
  });
}

const CAMPI_FILIERA_ITALIA = [
  "ingress-paese-nascita",
  "ingress-paese-ingrasso",
  "ingress-paese-macellazione",
  "ingress-paese-sezionamento",
];

function filieraTuttaItalia() {
  const nome = nomePaeseDaCodice("IT");
  if (!nome || importazioneIncompleta) return false;
  const atteso = nome.trim().toLocaleLowerCase("it");
  return CAMPI_FILIERA_ITALIA.every((id) => {
    const valore = $(id)?.value.trim().toLocaleLowerCase("it") || "";
    return valore === atteso;
  });
}

function aggiornaScorciatoieFiliera() {
  const stesso = $("ingress-stesso-paese");
  const italia = $("ingress-filiera-italia");
  const origine = $("ingress-origine-unica");
  const importata = $("ingress-import-incompleto");
  const senzaPaesi = paesiNonDisponibili();
  if (stesso) stesso.disabled = senzaPaesi || importazioneIncompleta;
  if (italia) {
    italia.disabled = senzaPaesi || importazioneIncompleta;
    italia.setAttribute("aria-pressed", String(filieraTuttaItalia()));
  }
  if (origine) origine.disabled = senzaPaesi;
  if (importata) importata.disabled = senzaPaesi;
}

function aggiornaLanciPaesi() {
  LANCI_PAESE.forEach(aggiornaLancioPaese);
  aggiornaLancioTesto(
    $("ingress-allevato-apri"),
    $("ingress-allevato")?.value.trim() || "",
    "Seleziona dove è stato allevato",
  );
  aggiornaLancioCategoria();
  aggiornaScorciatoieFiliera();
  aggiornaChipPaesi();
}

function isoConOffset(giorni) {
  const data = new Date();
  data.setDate(data.getDate() + giorni);
  const mese = String(data.getMonth() + 1).padStart(2, "0");
  const giorno = String(data.getDate()).padStart(2, "0");
  return `${data.getFullYear()}-${mese}-${giorno}`;
}

function aggiornaChipDate() {
  const oggi = isoConOffset(0);
  const ieri = isoConOffset(-1);
  document.querySelectorAll("[data-data-rapida]").forEach((chip) => {
    const input = $(chip.dataset.target);
    const atteso = chip.dataset.dataRapida === "ieri" ? ieri : oggi;
    const attivo = Boolean(input) && !input.disabled && input.value === atteso;
    chip.setAttribute("aria-pressed", String(attivo));
  });
}

function aggiornaControlliData() {
  const select = $("ingress-tipo-data");
  const data = $("ingress-data-lotto");
  if (!select || !data) return;
  const attiva = Boolean(select.value);
  data.disabled = !attiva;
  if (!attiva) data.value = "";
  document.querySelectorAll("[data-tipo-data]").forEach((tasto) => {
    tasto.setAttribute("aria-pressed", String(tasto.dataset.tipoData === select.value));
  });
  document.querySelectorAll('[data-target="ingress-data-lotto"]').forEach((chip) => {
    chip.disabled = !attiva;
  });
  aggiornaChipDate();
  aggiornaLanciData();
}

function aggiornaChipTemperatura() {
  const valore = Number($("ingress-temperatura")?.value);
  document.querySelectorAll("[data-temperatura]").forEach((chip) => {
    chip.setAttribute("aria-pressed", String(Number(chip.dataset.temperatura) === valore));
  });
}

function applicaDataRapida(id, quando) {
  const input = $(id);
  if (!input || input.disabled) return;
  input.value = isoConOffset(quando === "ieri" ? -1 : 0);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  aggiornaChipDate();
  aggiornaLanciData();
}

function applicaTipoData(valore) {
  const select = $("ingress-tipo-data");
  if (!select || select.value === valore) {
    aggiornaControlliData();
    return;
  }
  select.value = valore;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  aggiornaControlliData();
}

function applicaTemperatura(gradi) {
  const input = $("ingress-temperatura");
  if (!input) return;
  input.value = String(gradi);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  aggiornaChipTemperatura();
}

async function applicaPaeseRapido(inputId, codice) {
  if (codice === "altro") {
    if (inputId === "ingress-allevato") {
      await scegliAllevato();
    } else {
      const lancio = LANCI_PAESE.find((voce) => voce.input === inputId);
      if (lancio) await scegliPaese(lancio);
    }
    aggiornaChipPaesi();
    return;
  }
  const nome = nomePaeseDaCodice(codice);
  if (!nome) return;
  if (inputId === "ingress-allevato") {
    origineUnica = false;
    scriviAllevato(nome);
    aggiornaAnteprimaIdentita();
    return;
  }
  if (inputId === "ingress-macellato") origineUnica = false;
  const lancio = LANCI_PAESE.find((voce) => voce.input === inputId);
  if (!lancio) return;
  scriviPaese(lancio, nome);
  aggiornaAnteprimaIdentita();
}

function applicaFilieraItalia() {
  const nome = nomePaeseDaCodice("IT");
  if (!nome || importazioneIncompleta) return;
  CAMPI_FILIERA_ITALIA.forEach((input) => {
      const lancio = LANCI_PAESE.find((voce) => voce.input === input);
      if (lancio) scriviPaese(lancio, nome);
    });
  aggiornaAnteprimaIdentita();
}

function opzioniCarcassaAttive(categoria) {
  return categorieCarcassa
    .filter((voce) => voce.attivo && voce.categoria_articolo === categoria)
    .slice()
    .sort((a, b) => ORDINE_CARCASSA.indexOf(a.codice) - ORDINE_CARCASSA.indexOf(b.codice))
    .map((voce) => ({
      value: voce.codice,
      label: `${voce.codice} — ${voce.etichetta}`,
    }));
}

async function ricaricaCategorieCarcassa() {
  try {
    categorieCarcassa = await api("/api/v1/categorie-carcassa");
  } catch (error) {
    categorieCarcassa = [];
    const box = $("ingress-load-error");
    const messaggio = `Impossibile caricare categorie carcassa: ${error.message}`;
    if (box && !box.textContent.includes("categorie carcassa")) {
      box.textContent = box.textContent ? `${box.textContent} ${messaggio}` : messaggio;
    }
  }
  if (categoriaRichiedeIdentitaBovina(categoriaSelezionata)) aggiornaCampiBovini();
}

function aggiornaLancioCategoria() {
  const bottone = $("ingress-categoria-bovina-apri");
  const select = $("ingress-categoria-bovina");
  if (!bottone || !select) return;
  const etichetta = select.selectedIndex >= 0
    ? select.options[select.selectedIndex]?.textContent || ""
    : "";
  const vuoto = !select.value;
  bottone.dataset.vuoto = String(vuoto);
  const valore = bottone.querySelector(".ingresso-scelta-valore");
  if (valore) {
    valore.textContent = vuoto ? "Seleziona categoria" : etichetta;
    valore.dataset.vuoto = String(vuoto);
  } else {
    bottone.textContent = vuoto ? "Seleziona categoria" : etichetta;
  }
}

function scriviPaese(lancio, valore) {
  const input = $(lancio.input);
  if (input) input.value = valore;
  aggiornaLancioPaese(lancio);
  aggiornaChipPaesi();
  aggiornaScorciatoieFiliera();
}

async function scegliPaese(lancio) {
  if (!paesi.length) return;
  const attuale = $(lancio.input).value
    .split(",")
    .map((parte) => parte.trim())
    .filter(Boolean);
  const scelta = await apriSceltaModale({
    titolo: lancio.titolo,
    frequenzaChiave: lancio.chiave,
    multipla: lancio.multipla,
    selezionati: lancio.multipla ? attuale : [],
    elementi: elementiPaesi(),
  });
  if (!scelta.confermata) return;
  if (lancio.input === "ingress-macellato") origineUnica = false;
  const valore = lancio.multipla ? scelta.ids.join(", ") : (scelta.id || "");
  scriviPaese(lancio, valore);
  aggiornaAnteprimaIdentita();
}

async function scegliStessoPaese() {
  if (!paesi.length) return;
  const scelta = await apriSceltaModale({
    titolo: "Nascita, allevamento e macellazione",
    frequenzaChiave: "paesi-stesso",
    elementi: elementiPaesi(),
  });
  if (!scelta.confermata || !scelta.id) return;
  ["ingress-paese-nascita", "ingress-paese-ingrasso", "ingress-paese-macellazione"]
    .forEach((input) => {
      const lancio = LANCI_PAESE.find((voce) => voce.input === input);
      scriviPaese(lancio, scelta.id);
    });
  aggiornaAnteprimaIdentita();
}

function azzeraControlloIngressoFacoltativo() {
  $("ingress-note-lotto").value = "";
  $("ingress-tipo-data").value = "";
  $("ingress-data-lotto").value = "";
  $("ingress-temperatura").value = "";
  aggiornaControlliData();
  aggiornaChipTemperatura();
}

function aggiornaCampiBovini() {
  const blocco = $("ingress-bovina");
  const blocco1337 = $("ingress-1337");
  const campoOrigine = $("ingress-origine-campo");
  const filiera = $("ingresso-blocco-filiera");
  const bloccoControllo = $("ingresso-blocco-controllo");
  if (!blocco || !campoOrigine) return;
  const bovino = categoriaRichiedeIdentitaBovina(categoriaSelezionata);
  const carne1337 = categoriaRichiedeIdentita1337(categoriaSelezionata);
  const controlloIngresso = categoriaRichiedeControlloIngresso(categoriaSelezionata);
  if (bloccoControllo) bloccoControllo.hidden = !controlloIngresso;
  if (!controlloIngresso) azzeraControlloIngressoFacoltativo();
  blocco.hidden = !bovino;
  if (blocco1337) blocco1337.hidden = !carne1337;
  if (filiera) filiera.hidden = !bovino && !carne1337;
  const anteprimaRiga = $("ingress-anteprima-riga");
  const anteprimaCampo = $("ingress-anteprima-campo");
  const mostraAnteprima = bovino || carne1337;
  if (anteprimaRiga) anteprimaRiga.hidden = !mostraAnteprima;
  if (anteprimaCampo) anteprimaCampo.hidden = !mostraAnteprima;
  campoOrigine.hidden = bovino || carne1337;
  document.querySelectorAll(".campo-bovino").forEach((nodo) => {
    nodo.hidden = !bovino;
  });
  document.querySelectorAll(".campo-1337").forEach((nodo) => {
    nodo.hidden = !carne1337;
  });
  if (!bovino) {
    const anteprima = $("ingress-bovina-anteprima");
    if (anteprima) anteprima.textContent = "";
  }
  if (!carne1337) {
    const anteprima1337 = $("ingress-1337-anteprima");
    if (anteprima1337) anteprima1337.textContent = "";
  }
  const continuaFiliera = $("btn-continua-filiera");
  const aggiungiSubito = $("btn-aggiungi-ingresso");
  const richiedeFiliera = bovino || carne1337;
  if (continuaFiliera) continuaFiliera.hidden = Boolean(categoriaSelezionata) && !richiedeFiliera;
  if (aggiungiSubito) aggiungiSubito.hidden = !categoriaSelezionata || richiedeFiliera;
  if (bovino) {
    const select = $("ingress-categoria-bovina");
    const precedente = select.value;
    select.replaceChildren();
    opzioniCarcassaAttive(categoriaSelezionata).forEach((opzione) => {
      const option = document.createElement("option");
      option.value = opzione.value;
      option.textContent = opzione.label;
      select.appendChild(option);
    });
    if ([...select.options].some((option) => option.value === precedente)) {
      select.value = precedente;
    }
    aggiornaLancioCategoria();
    impostaImportazioneIncompleta(importazioneIncompleta);
  }
  aggiornaAnteprimaIdentita();
}

async function scegliCategoriaBovina() {
  const scelta = await apriSceltaModale({
    titolo: "Categoria di carcassa",
    frequenzaChiave: `categoria-bovina:${categoriaSelezionata || "bovino"}`,
    elementi: opzioniCarcassaAttive(categoriaSelezionata).map((opzione) => ({
      id: opzione.value,
      etichetta: opzione.label,
    })),
  });
  if (!scelta.confermata || !scelta.id) return;
  $("ingress-categoria-bovina").value = scelta.id;
  aggiornaLancioCategoria();
  aggiornaAnteprimaIdentita();
}

function impostaImportazioneIncompleta(attiva) {
  importazioneIncompleta = attiva;
  const pulsante = $("ingress-import-incompleto");
  const completa = $("ingress-bovina-completa");
  if (pulsante) pulsante.setAttribute("aria-pressed", String(attiva));
  if (completa) completa.hidden = attiva;
  document.querySelectorAll(".campo-bovina-completo").forEach((nodo) => {
    nodo.hidden = attiva;
  });
  aggiornaScorciatoieFiliera();
  if (attiva) {
    ["ingress-codice-riferimento", "ingress-bollo-sezionamento"].forEach((id) => {
      const campo = $(id);
      if (campo) campo.value = "";
    });
    ["ingress-paese-nascita", "ingress-paese-ingrasso", "ingress-paese-sezionamento"]
      .forEach((id) => {
        const lancio = LANCI_PAESE.find((voce) => voce.input === id);
        if (lancio) scriviPaese(lancio, "");
      });
  }
}

async function scegliAllevato() {
  const modo = await apriSceltaModale({
    titolo: "Allevato in",
    frequenzaChiave: "allevamento-1337-modo",
    elementi: [
      { id: "paesi", etichetta: "Uno o più paesi" },
      ...FORMULE_ALLEVAMENTO.map((formula) => ({ id: formula, etichetta: formula })),
    ],
  });
  if (!modo.confermata || !modo.id) return;
  origineUnica = false;
  if (modo.id !== "paesi") {
    scriviAllevato(modo.id);
    aggiornaAnteprimaIdentita();
    return;
  }
  const attuale = $("ingress-allevato").value
    .split(",")
    .map((parte) => parte.trim())
    .filter((parte) => parte && !FORMULE_ALLEVAMENTO.includes(parte));
  const scelta = await apriSceltaModale({
    titolo: "Paesi di allevamento",
    frequenzaChiave: "paesi-allevamento-1337",
    multipla: true,
    selezionati: attuale,
    elementi: elementiPaesi(),
  });
  if (!scelta.confermata) return;
  scriviAllevato(scelta.ids.join(", "));
  aggiornaAnteprimaIdentita();
}

function scriviAllevato(valore) {
  const input = $("ingress-allevato");
  if (input) input.value = valore;
  aggiornaLancioTesto(
    $("ingress-allevato-apri"),
    valore,
    "Seleziona dove è stato allevato",
  );
  aggiornaChipPaesi();
}

async function scegliOrigineUnica() {
  const scelta = await apriSceltaModale({
    titolo: "Nato, allevato e macellato in questo paese. Confermo di poterlo provare.",
    frequenzaChiave: "paesi-origine-unica",
    elementi: elementiPaesi(),
  });
  if (!scelta.confermata || !scelta.id) return;
  origineUnica = true;
  scriviAllevato(scelta.id);
  const macellato = LANCI_PAESE.find((voce) => voce.input === "ingress-macellato");
  if (macellato) scriviPaese(macellato, scelta.id);
  aggiornaAnteprimaIdentita();
}

function leggiCampiBovini() {
  return {
    categoria: $("ingress-categoria-bovina").value,
    dataMacellazione: $("ingress-data-macellazione").value,
    codice: $("ingress-codice-riferimento").value.trim(),
    bollo: $("ingress-bollo-macello").value.trim(),
    nascita: $("ingress-paese-nascita").value.trim(),
    ingrasso: $("ingress-paese-ingrasso").value.trim(),
    macellazione: $("ingress-paese-macellazione").value.trim(),
    paeseSezionamento: $("ingress-paese-sezionamento").value.trim(),
    bolloSezionamento: $("ingress-bollo-sezionamento").value.trim(),
  };
}

function leggiCampi1337() {
  return {
    allevato: $("ingress-allevato").value.trim(),
    macellato: $("ingress-macellato").value.trim(),
  };
}

function aggiornaAnteprimaIdentita() {
  aggiornaAnteprimaBovina();
  aggiornaAnteprima1337();
}

function testoAnteprimaEtichettaCorrente() {
  if (categoriaRichiedeIdentitaBovina(categoriaSelezionata)) {
    return $("ingress-bovina-anteprima")?.textContent?.trim() || "";
  }
  if (categoriaRichiedeIdentita1337(categoriaSelezionata)) {
    return $("ingress-1337-anteprima")?.textContent?.trim() || "";
  }
  return "";
}

let dialogAnteprimaEtichetta = null;

function assicuratiDialogAnteprimaEtichetta() {
  if (dialogAnteprimaEtichetta) return dialogAnteprimaEtichetta;
  const dialog = document.createElement("dialog");
  dialog.className = "paesi-dialog ingresso-anteprima-dialog";
  dialog.setAttribute("aria-labelledby", "ingress-anteprima-dialog-titolo");
  const testata = document.createElement("div");
  testata.className = "paesi-dialog-testata";
  const titolo = document.createElement("h2");
  titolo.id = "ingress-anteprima-dialog-titolo";
  titolo.textContent = "Anteprima etichetta";
  const chiudi = document.createElement("button");
  chiudi.type = "button";
  chiudi.className = "btn ghost paesi-annulla";
  chiudi.textContent = "Chiudi";
  chiudi.addEventListener("click", () => dialog.close());
  testata.append(titolo, chiudi);
  const corpo = document.createElement("p");
  corpo.className = "ingresso-anteprima-corpo";
  corpo.dataset.anteprimaCorpo = "true";
  const azioni = document.createElement("div");
  azioni.className = "paesi-dialog-azioni";
  const conferma = document.createElement("button");
  conferma.type = "button";
  conferma.className = "btn primary";
  conferma.textContent = "Chiudi";
  conferma.addEventListener("click", () => dialog.close());
  azioni.appendChild(conferma);
  dialog.append(testata, corpo, azioni);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dialog.close();
  });
  document.body.appendChild(dialog);
  dialogAnteprimaEtichetta = dialog;
  return dialog;
}

function apriAnteprimaEtichetta() {
  aggiornaAnteprimaIdentita();
  const dialog = assicuratiDialogAnteprimaEtichetta();
  const corpo = dialog.querySelector("[data-anteprima-corpo]");
  const testo = testoAnteprimaEtichettaCorrente();
  corpo.textContent = testo
    || "Compila i dati di filiera e identificazione per vedere l'anteprima dell'etichetta.";
  corpo.dataset.vuoto = String(!testo);
  dialog.showModal();
}

function aggiornaAnteprimaBovina() {
  const anteprima = $("ingress-bovina-anteprima");
  if (!anteprima || !categoriaRichiedeIdentitaBovina(categoriaSelezionata)) return;
  const campi = leggiCampiBovini();
  const selezionati = articoliAttivi().filter((articolo) =>
    articoliSelezionati.has(String(articolo.id)));
  const nomeArticolo = selezionati.length === 1 ? selezionati[0].nome : "";
  if (importazioneIncompleta) {
    const frase = anteprimaBovina({
      categoria: campi.categoria,
      paeseNascita: "",
      paeseIngrasso: "",
      paeseMacellazione: "",
      nomeArticolo,
    });
    const origine = testoImportNonUe(campi.macellazione);
    anteprima.textContent = [frase, origine].filter(Boolean).join(" · ");
    return;
  }
  anteprima.textContent = anteprimaBovina({
    categoria: campi.categoria,
    paeseNascita: campi.nascita,
    paeseIngrasso: campi.ingrasso,
    paeseMacellazione: campi.macellazione,
    nomeArticolo,
  });
}

function aggiornaAnteprima1337() {
  const anteprima = $("ingress-1337-anteprima");
  const pulsante = $("ingress-origine-unica");
  if (pulsante) pulsante.setAttribute("aria-pressed", String(origineUnica));
  if (!anteprima || !categoriaRichiedeIdentita1337(categoriaSelezionata)) return;
  const campi = leggiCampi1337();
  anteprima.textContent = testoOrigine1337({
    allevato: campi.allevato,
    macellato: campi.macellato,
    origineUnica,
  });
}

async function caricaDatiIngresso() {
  if (datiCaricati) return;
  if (caricamentoDati) return caricamentoDati;

  $("ingress-load-error").textContent = "";
  caricamentoDati = Promise.allSettled([
    api("/api/v1/fornitori"),
    api("/api/v1/articoli"),
    api("/api/v1/paesi"),
    api("/api/v1/categorie-carcassa"),
  ]).then((results) => {
    const endpoints = ["fornitori", "articoli", "paesi", "categorie carcassa"];
    const errors = [];
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        const detail = result.reason?.message || String(result.reason || "errore sconosciuto");
        errors.push(`Impossibile caricare ${endpoints[index]}: ${detail}`);
      }
    });
    if (errors.length) $("ingress-load-error").textContent = errors.join(" ");

    if (results[0].status === "fulfilled") {
      fornitori = results[0].value.filter((fornitore) => Number(fornitore.flag1_ing_merce) === 1);
      renderFornitori();
    } else {
      const select = $("ingress-fornitore");
      select.replaceChildren();
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Errore nel caricamento fornitori";
      select.appendChild(option);
      select.disabled = true;
      const apri = $("ingress-fornitore-apri");
      if (apri) {
        apri.disabled = true;
        apri.textContent = "Errore nel caricamento fornitori";
        apri.dataset.vuoto = "true";
      }
    }
    if (results[1].status === "fulfilled") articoli = results[1].value;
    if (results[2].status === "fulfilled") {
      paesi = results[2].value;
      paesiErrore = "";
    } else {
      paesi = [];
      paesiErrore = "Errore nel caricamento paesi";
    }
    categorieCarcassa = results[3].status === "fulfilled" ? results[3].value : [];
    aggiornaLanciPaesi();

    if (results[1].status === "fulfilled") {
      renderCategorie();
      renderArticoli();
    }
    datiCaricati = results.every((result) => result.status === "fulfilled");
  }).finally(() => {
    caricamentoDati = null;
  });
  return caricamentoDati;
}

function azzeraCampiArticoloIngresso() {
  categoriaSelezionata = null;
  quartoBovino = "anteriore";
  articoliSelezionati.clear();
  $("ingress-quantita").value = "";
  $("ingress-lotto-fornitore").value = "";
  $("ingress-origine").value = "";
  if ($("ingress-categoria-bovina")) $("ingress-categoria-bovina").value = "";
  if ($("ingress-data-macellazione")) $("ingress-data-macellazione").value = "";
  if ($("ingress-codice-riferimento")) $("ingress-codice-riferimento").value = "";
  if ($("ingress-bollo-macello")) $("ingress-bollo-macello").value = "";
  if ($("ingress-paese-nascita")) $("ingress-paese-nascita").value = "";
  if ($("ingress-paese-ingrasso")) $("ingress-paese-ingrasso").value = "";
  if ($("ingress-paese-macellazione")) $("ingress-paese-macellazione").value = "";
  if ($("ingress-paese-sezionamento")) $("ingress-paese-sezionamento").value = "";
  if ($("ingress-bollo-sezionamento")) $("ingress-bollo-sezionamento").value = "";
  if ($("ingress-allevato")) $("ingress-allevato").value = "";
  if ($("ingress-macellato")) $("ingress-macellato").value = "";
  origineUnica = false;
  importazioneIncompleta = false;
  pulisciEsitoArticolo();
  impostaImportazioneIncompleta(false);
  aggiornaLanciPaesi();
  $("ingress-note-lotto").value = "";
  $("ingress-tipo-data").value = "";
  $("ingress-data-lotto").value = "";
  $("ingress-temperatura").value = "";
  aggiornaControlliData();
  aggiornaChipTemperatura();
  renderCategorie();
  renderArticoli();
  aggiornaCampiBovini();
}

function mostraEsitoArticolo(testo, esito) {
  const step = stepIngressoAttivo();
  const alto = $("ingress-articoli-feedback");
  if (alto && (step !== 3 || testo === "")) alto.textContent = testo;
  ["ingress-azioni-feedback", "ingress-filiera-feedback"].forEach((id) => {
    const basso = $(id);
    if (!basso) return;
    const sulPassoFiliera = id === "ingress-filiera-feedback";
    if (testo !== "" && sulPassoFiliera !== (step === 3)) return;
    basso.textContent = testo;
    basso.hidden = testo === "";
    basso.classList.toggle("success", esito === "success");
    basso.classList.toggle("error", esito === "error");
  });
}

function erroreDatiArticolo() {
  const letturaQuantita = leggiQuantitaRicevuta($("ingress-quantita"));
  if (!categoriaSelezionata) return "Seleziona prima una categoria.";
  if (articoliSelezionati.size === 0) return "Seleziona almeno un articolo.";
  if (!quantitaRicevutaValida(letturaQuantita)) {
    return "Inserisci una quantità valida, da 0,001 a 999.999.999,999, con massimo 3 decimali.";
  }
  if (categoriaRichiedeControlloIngresso(categoriaSelezionata)) {
    if (!leggiTemperaturaIngresso($("ingress-temperatura")).ok) {
      return "Inserisci una temperatura compresa tra -100 e 100 °C, con massimo 2 decimali.";
    }
    if ($("ingress-tipo-data").value && !$("ingress-data-lotto").value) {
      return "Inserisci la data indicata dal fornitore.";
    }
  }
  return "";
}

function pulisciEsitoArticolo() {
  mostraEsitoArticolo("", "");
}

function leggiTemperaturaIngresso(input) {
  const grezzo = String(input?.value ?? "").trim();
  if (grezzo === "") return { ok: true, valore: null };
  const normalizzato = grezzo.replace(",", ".");
  const numero = Number(normalizzato);
  const decimali = normalizzato.split(".")[1] || "";
  const ok = Number.isFinite(numero) && numero >= -100 && numero <= 100 && decimali.length <= 2;
  return { ok, valore: ok ? numero.toFixed(2) : null };
}

function aggiungiRighe() {
  const erroreBase = erroreDatiArticolo();
  if (erroreBase) {
    if (stepIngressoAttivo() === 3) mostraStep(2);
    mostraEsitoArticolo(erroreBase, "error");
    return;
  }
  const { quantita } = leggiQuantitaRicevuta($("ingress-quantita"));
  const controlloIngresso = categoriaRichiedeControlloIngresso(categoriaSelezionata);
  let temperaturaIngresso = null;
  let noteLotto = "";
  let tipoData = "";
  let dataLotto = "";
  if (controlloIngresso) {
    temperaturaIngresso = leggiTemperaturaIngresso($("ingress-temperatura")).valore;
    noteLotto = $("ingress-note-lotto").value.trim();
    tipoData = $("ingress-tipo-data").value;
    dataLotto = $("ingress-data-lotto").value;
  }
  const lottoFornitore = $("ingress-lotto-fornitore").value.trim();
  const bovino = categoriaRichiedeIdentitaBovina(categoriaSelezionata);
  const carne1337 = categoriaRichiedeIdentita1337(categoriaSelezionata);
  const campiBovini = bovino ? leggiCampiBovini() : null;
  const campi1337 = carne1337 ? leggiCampi1337() : null;
  if (bovino) {
    const dataDocumento = $("ingress-data").value;
    const baseOk = campiBovini.categoria && campiBovini.bollo
      && campiBovini.macellazione && campiBovini.dataMacellazione;
    const completiOk = campiBovini.codice && campiBovini.nascita && campiBovini.ingrasso
      && campiBovini.paeseSezionamento && campiBovini.bolloSezionamento;
    if (!baseOk || (!importazioneIncompleta && !completiOk)) {
      mostraEsitoArticolo(importazioneIncompleta
        ? "Per la carne importata senza dati completi servono categoria di carcassa, data di macellazione, bollo del macello e paese di macellazione."
        : "Per vitello, vitellone e bovino adulto servono categoria di carcassa, data di macellazione, codice di riferimento, bollo del macello, paesi di nascita, allevamento e macellazione, paese e numero del laboratorio di sezionamento.",
      "error");
      return;
    }
    if (dataDocumento && campiBovini.dataMacellazione > dataDocumento) {
      mostraEsitoArticolo(
        "La data di macellazione non può essere successiva alla data del documento.",
        "error",
      );
      return;
    }
  }
  if (carne1337) {
    if (!lottoFornitore) {
      mostraEsitoArticolo(
        "Per suino, agnello, capretto e pollame serve il lotto del fornitore.",
        "error",
      );
      return;
    }
    if (!campi1337.allevato || !campi1337.macellato) {
      mostraEsitoArticolo(
        "Indicare dove l'animale è stato allevato e dove è stato macellato.",
        "error",
      );
      return;
    }
  }
  const origine = bovino
    ? (importazioneIncompleta
      ? testoImportNonUe(campiBovini.macellazione)
      : testoOrigine(campiBovini.nascita, campiBovini.ingrasso, campiBovini.macellazione))
    : (carne1337
      ? testoOrigine1337({
        allevato: campi1337.allevato,
        macellato: campi1337.macellato,
        origineUnica,
      })
      : $("ingress-origine").value.trim());
  const selezionati = articoliAttivi().filter((articolo) =>
    articoliSelezionati.has(String(articolo.id)));
  selezionati.forEach((articolo) => {
    righeIngresso.push({
      id: prossimoIdRiga++,
      articoloId: articolo.id,
      articolo: articolo.nome,
      categoria: articolo.categoria?.trim() || "Senza categoria",
      unitaMisura: articolo.unita_misura,
      quantita,
      lottoFornitore: lottoFornitore || null,
      origine: origine || null,
      denominazione: bovino ? denominazioneDaCategoria(campiBovini.categoria) : null,
      nomeVendita: bovino
        ? nomeVendita(articolo.nome, denominazioneDaCategoria(campiBovini.categoria))
        : null,
      categoriaBovina: bovino ? campiBovini.categoria : null,
      codiceRiferimento: bovino && !importazioneIncompleta ? campiBovini.codice : null,
      bolloMacello: bovino ? campiBovini.bollo : null,
      paeseNascita: bovino && !importazioneIncompleta ? campiBovini.nascita : null,
      paeseIngrasso: bovino
        ? (importazioneIncompleta ? null : campiBovini.ingrasso)
        : (carne1337 ? campi1337.allevato : null),
      paeseMacellazione: bovino
        ? campiBovini.macellazione
        : (carne1337 ? campi1337.macellato : null),
      dataMacellazione: bovino ? campiBovini.dataMacellazione : null,
      paeseSezionamento: bovino && !importazioneIncompleta ? campiBovini.paeseSezionamento : null,
      bolloSezionamento: bovino && !importazioneIncompleta ? campiBovini.bolloSezionamento : null,
      importazioneIncompleta: bovino && importazioneIncompleta,
      origineUnica: carne1337 && origineUnica,
      noteLotto: noteLotto || null,
      dataScadenza: tipoData === "scadenza" ? dataLotto : null,
      dataTmc: tipoData === "tmc" ? dataLotto : null,
      temperaturaIngresso,
    });
  });
  if (selezionati.length === 0) {
    mostraEsitoArticolo("Seleziona almeno un articolo.", "error");
    return;
  }
  const messaggioAggiunta = `${selezionati.length} ${selezionati.length === 1 ? "articolo aggiunto" : "articoli aggiunti"} al riepilogo.`;
  azzeraCampiArticoloIngresso();
  $("ingress-error").textContent = "";
  $("ingress-error").classList.remove("success");
  aggiornaRiepilogo();
  mostraStep(2);
  mostraEsitoArticolo(messaggioAggiunta, "success");
}

function pulisciErroreIntestazione() {
  $("ingress-header-error").textContent = "";
}

async function documentoGiaRegistrato() {
  const params = new URLSearchParams({
    data: $("ingress-data").value,
    fornitore_id: $("ingress-fornitore").value,
    numero_ddt: $("ingress-ddt").value.trim(),
  });
  const risposta = await api(`/api/v1/tracciabilita/ingressi/duplicato?${params}`);
  return Boolean(risposta.duplicato);
}

function azzeraIngresso() {
  $("ingress-fornitore").value = "";
  aggiornaEtichettaFornitore();
  $("ingress-data").value = dataLocaleISO();
  aggiornaLanciData();
  $("ingress-ddt").value = "";
  azzeraCampiArticoloIngresso();
  righeIngresso = [];
  prossimoIdRiga = 1;
  $("btn-salva-ingresso").disabled = false;
  $("ingress-success").textContent = "";
  $("ingress-success").classList.remove("success");
  $("ingress-error").textContent = "";
  $("ingress-articoli-feedback").textContent = "";
  pulisciErroreIntestazione();
  mostraStep(1);
  aggiornaRiepilogo();
}

export function openIngressoMerce() {
  document.querySelectorAll(".panel").forEach((panel) => panel.classList.remove("active"));
  $("view-ingresso-merce").classList.add("active");
  document.querySelectorAll(".nav-item").forEach((button) =>
    button.classList.toggle("active", button.dataset.view === "ingresso-merce"));
  if (!$("ingress-data").value) $("ingress-data").value = dataLocaleISO();
  aggiornaLanciData();
  aggiornaRiepilogo();
  const primaVolta = !datiCaricati && !caricamentoDati;
  const pronto = caricaDatiIngresso();
  if (!primaVolta) {
    pronto.then(() => ricaricaCategorieCarcassa());
  }
}

async function selezionaArticoloDaScanner(codice) {
  await caricaDatiIngresso();
  let articolo = articoliAttivi().find((item) => String(item.ean || "") === codice);
  if (!articolo) {
    try {
      const remoto = await api("/api/v1/articoli/ean/" + encodeURIComponent(codice));
      articolo = articoliAttivi().find((item) => String(item.id) === String(remoto.id));
    } catch (error) {
      articolo = null;
    }
  }
  mostraStep(2);
  if (!articolo) {
    $("ingress-articoli-feedback").textContent = "Nessun articolo attivo con questo codice a barre.";
    return;
  }
  categoriaSelezionata = articolo.categoria?.trim() || "Senza categoria";
  origineUnica = false;
  importazioneIncompleta = false;
  if (categoriaSelezionata === "Bovino") {
    const quarto = quartoBovinoPerCodice(articolo.codice);
    if (quarto) {
      quartoBovino = quarto;
    }
  } else {
    quartoBovino = "anteriore";
  }
  articoliSelezionati.clear();
  articoliSelezionati.add(String(articolo.id));
  $("ingress-quantita").value = "";
  renderCategorie();
  renderArticoli();
  aggiornaCampiBovini();
  $("ingress-articoli-feedback").textContent = testoConfermaTaglio(articolo.nome);
  $("ingress-quantita").focus();
}

const MASSIMO_RECENTI_TESTO = 6;
let dialogTesto = null;
let sessioneTesto = null;
let ignoraFocusTestoFino = 0;

function normalizzaTestoTastiera(valore, massimo = 64) {
  return String(valore ?? "")
    .toLocaleUpperCase("it")
    .replace(/[^A-Z0-9/-]/g, "")
    .slice(0, massimo);
}

function leggiTestiRecenti(chiave, massimo) {
  try {
    const dati = JSON.parse(localStorage.getItem(chiave) || "[]");
    if (!Array.isArray(dati)) return [];
    return dati
      .map((voce) => normalizzaTestoTastiera(voce, massimo))
      .filter(Boolean)
      .slice(0, MASSIMO_RECENTI_TESTO);
  } catch {
    return [];
  }
}

function registraTestoRecente(chiave, valore, massimo) {
  const pulito = normalizzaTestoTastiera(valore, massimo);
  if (!pulito) return;
  const recenti = [pulito, ...leggiTestiRecenti(chiave, massimo).filter((voce) => voce !== pulito)]
    .slice(0, MASSIMO_RECENTI_TESTO);
  try {
    localStorage.setItem(chiave, JSON.stringify(recenti));
  } catch {
    /* il testo resta nel campo anche se l'elenco non si salva */
  }
}

function aggiornaDisplayTesto() {
  const display = dialogTesto?.querySelector("[data-testo-display]");
  if (!display || !sessioneTesto) return;
  const vuoto = !sessioneTesto.testo;
  display.textContent = vuoto ? sessioneTesto.titolo : sessioneTesto.testo;
  display.dataset.vuoto = String(vuoto);
}

function aggiungiCarattereTesto(carattere) {
  if (!sessioneTesto || sessioneTesto.testo.length >= sessioneTesto.massimo) return;
  sessioneTesto.testo += carattere;
  aggiornaDisplayTesto();
}

function costruisciTastieraTesto() {
  const contenitore = dialogTesto?.querySelector("[data-testo-tastiera]");
  if (!contenitore) return;
  montaTastieraQwerty(contenitore, {
    classeTasto: "paesi-tasto",
    onLettera: (lettera) => aggiungiCarattereTesto(lettera),
    tastiExtra: [
      { testo: "-", onClick: () => aggiungiCarattereTesto("-") },
      { testo: "/", onClick: () => aggiungiCarattereTesto("/") },
      {
        testo: "C",
        ariaLabel: "Cancella tutto",
        onClick: () => {
          if (!sessioneTesto) return;
          sessioneTesto.testo = "";
          aggiornaDisplayTesto();
        },
      },
      {
        testo: "CANC",
        classe: "qwerty-canc",
        ariaLabel: "Cancella carattere",
        onClick: () => {
          if (!sessioneTesto) return;
          sessioneTesto.testo = sessioneTesto.testo.slice(0, -1);
          aggiornaDisplayTesto();
        },
      },
    ],
  });
  const cifre = document.createElement("div");
  cifre.className = "qwerty-riga";
  cifre.dataset.riga = "extra";
  "1234567890".split("").forEach((cifra) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-tasto";
    tasto.textContent = cifra;
    tasto.addEventListener("click", () => aggiungiCarattereTesto(cifra));
    cifre.appendChild(tasto);
  });
  const extra = contenitore.querySelector('[data-riga="extra"]');
  if (extra) contenitore.insertBefore(cifre, extra);
  else contenitore.appendChild(cifre);
}

function disegnaTestiRecenti() {
  const contenitore = dialogTesto.querySelector("[data-testo-recenti]");
  contenitore.replaceChildren();
  const recenti = leggiTestiRecenti(sessioneTesto.chiave, sessioneTesto.massimo);
  contenitore.hidden = recenti.length === 0;
  recenti.forEach((testo) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-scorciatoia";
    tasto.textContent = testo;
    tasto.addEventListener("click", () => {
      sessioneTesto.testo = testo;
      chiudiTastieraTesto(true);
    });
    contenitore.appendChild(tasto);
  });
}

function chiudiTastieraTesto(conferma) {
  if (!dialogTesto?.open || !sessioneTesto) return;
  ignoraFocusTestoFino = Date.now() + 500;
  const { input, chiave, massimo } = sessioneTesto;
  if (conferma && input) {
    const valore = normalizzaTestoTastiera(sessioneTesto.testo, massimo);
    input.value = valore;
    if (valore) registraTestoRecente(chiave, valore, massimo);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  input?.blur();
  dialogTesto.close();
}

function assicuratiDialogTesto() {
  if (dialogTesto) return dialogTesto;
  const dialog = document.createElement("dialog");
  dialog.className = "paesi-dialog lotto-modale";
  dialog.setAttribute("aria-labelledby", "tastiera-testo-titolo");

  const testata = document.createElement("div");
  testata.className = "paesi-dialog-testata";
  const titolo = document.createElement("h2");
  titolo.id = "tastiera-testo-titolo";
  const annulla = document.createElement("button");
  annulla.type = "button";
  annulla.className = "paesi-annulla";
  annulla.textContent = "ANNULLA";
  annulla.addEventListener("click", () => chiudiTastieraTesto(false));
  testata.append(titolo, annulla);

  const display = document.createElement("p");
  display.className = "paesi-display";
  display.dataset.testoDisplay = "";
  display.dataset.vuoto = "true";
  display.setAttribute("aria-live", "polite");

  const recenti = document.createElement("div");
  recenti.className = "paesi-scorciatoie";
  recenti.dataset.testoRecenti = "";
  recenti.hidden = true;

  const tastiera = document.createElement("div");
  tastiera.dataset.testoTastiera = "";

  const azioni = document.createElement("div");
  azioni.className = "paesi-dialog-azioni";
  const conferma = document.createElement("button");
  conferma.type = "button";
  conferma.className = "btn primary";
  conferma.textContent = "Conferma";
  conferma.addEventListener("click", () => chiudiTastieraTesto(true));
  azioni.appendChild(conferma);

  dialog.append(testata, display, recenti, tastiera, azioni);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiTastieraTesto(false);
  });
  document.body.appendChild(dialog);
  dialogTesto = dialog;
  costruisciTastieraTesto();
  alCambioTastiera(costruisciTastieraTesto);
  return dialog;
}

function apriTastieraTesto(input, opzioni) {
  const dialog = assicuratiDialogTesto();
  if (dialog.open) return;
  const massimo = input.maxLength > 0 ? input.maxLength : 64;
  sessioneTesto = {
    input,
    titolo: opzioni.titolo,
    chiave: opzioni.chiaveRecenti,
    massimo,
    testo: normalizzaTestoTastiera(input.value, massimo),
  };
  dialog.querySelector("#tastiera-testo-titolo").textContent = opzioni.titolo;
  aggiornaDisplayTesto();
  disegnaTestiRecenti();
  dialog.showModal();
}

function collegaTastieraTesto(input, opzioni) {
  if (!input || input.dataset.tastieraTesto === "collegato") return;
  input.dataset.tastieraTesto = "collegato";
  input.readOnly = true;
  input.inputMode = "none";
  input.autocomplete = "off";
  input.setAttribute("aria-haspopup", "dialog");
  input.addEventListener("pointerdown", (event) => {
    event.preventDefault();
  });
  input.addEventListener("pointerup", (event) => {
    event.preventDefault();
    apriTastieraTesto(input, opzioni);
  });
  input.addEventListener("focus", () => {
    if (Date.now() < ignoraFocusTestoFino) {
      input.blur();
      return;
    }
    apriTastieraTesto(input, opzioni);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Tab") return;
    event.preventDefault();
  });
}

function unitaQuantitaIngresso() {
  const unita = new Set(
    articoli
      .filter((articolo) => articoliSelezionati.has(String(articolo.id)))
      .map((articolo) => String(articolo.unita_misura || "kg")),
  );
  return unita.size === 1 ? [...unita][0] : "kg";
}

function leggiQuantitaRicevuta(input) {
  const modo = modoQuantita(unitaQuantitaIngresso());
  const unitaIntere = unitaIntereDaValore(input.value, modo);
  const quantita = modo === "pz" ? unitaIntere : unitaIntere / 1000;
  return { quantita, modo, unitaIntere };
}

function quantitaRicevutaValida({ quantita, modo, unitaIntere }) {
  if (!Number.isFinite(quantita) || unitaIntere <= 0) return false;
  if (modo === "pz") return unitaIntere >= 1 && unitaIntere <= 999_999_999;
  return quantita >= 0.001 && quantita <= 999_999_999.999;
}

export function initIngressoMerce() {
  collegaTastieraTesto($("ingress-lotto-fornitore"), {
    titolo: "Lotto fornitore",
    chiaveRecenti: "gestlab-lotti-fornitore-recenti",
  });
  collegaTastieraTesto($("ingress-bollo-macello"), {
    titolo: "Bollo del macello",
    chiaveRecenti: "gestlab-bolli-macello-recenti",
  });
  collegaTastieraTesto($("ingress-codice-riferimento"), {
    titolo: "Codice di riferimento",
    chiaveRecenti: "gestlab-codici-riferimento-recenti",
  });
  collegaTastieraTesto($("ingress-bollo-sezionamento"), {
    titolo: "Numero del laboratorio di sezionamento",
    chiaveRecenti: "gestlab-bolli-sezionamento-recenti",
  });
  collegaTastieraTesto($("ingress-ddt"), {
    titolo: "Numero DDT",
    chiaveRecenti: "gestlab-ddt-recenti",
  });
  const inputQuantitaIngresso = $("ingress-quantita");
  inputQuantitaIngresso.type = "text";
  inputQuantitaIngresso.setAttribute("inputmode", "none");
  collegaTastieraQuantita(inputQuantitaIngresso, { unita: unitaQuantitaIngresso });
  collegaModaleData($("ingress-data"), {
    titolo: "Data documento",
    profilo: "passato",
    obbligatoria: true,
  });
  collegaModaleData($("ingress-data-lotto"), {
    titolo: "Data fornitore",
    profilo: "futuro",
    obbligatoria: false,
  });
  collegaModaleData($("ingress-data-macellazione"), {
    titolo: "Data di macellazione",
    profilo: "passato",
    obbligatoria: true,
    massimo: () => $("ingress-data")?.value || "",
  });
  const mostraDisegno = $("config-ingresso-mostra-disegno");
  mostraDisegno.checked = localStorage.getItem(MOSTRA_DISEGNO_INGRESSO_KEY) !== "false";
  mostraDisegno.addEventListener("change", () => {
    localStorage.setItem(MOSTRA_DISEGNO_INGRESSO_KEY, String(mostraDisegno.checked));
    renderArticoli();
  });
  registraScanner((codice) => {
    if (!$("view-ingresso-merce").classList.contains("active")) return false;
    selezionaArticoloDaScanner(codice);
    return true;
  });
  $("btn-reset-ingresso").addEventListener("click", azzeraIngresso);
  $("ingress-fornitore-apri").addEventListener("click", scegliFornitore);
  $("ingress-fornitore-apri").disabled = true;
  LANCI_PAESE.forEach((lancio) => {
    $(lancio.bottone)?.addEventListener("click", () => scegliPaese(lancio));
  });
  $("ingress-stesso-paese")?.addEventListener("click", scegliStessoPaese);
  $("ingress-filiera-italia")?.addEventListener("click", applicaFilieraItalia);
  $("view-ingresso-merce")?.addEventListener("click", (event) => {
    const paese = event.target.closest("[data-paese-rapido]");
    if (paese) {
      if (paese.disabled) return;
      applicaPaeseRapido(paese.dataset.lancio, paese.dataset.paeseRapido);
      return;
    }
    const dataRapida = event.target.closest("[data-data-rapida]");
    if (dataRapida) {
      if (dataRapida.disabled) return;
      applicaDataRapida(dataRapida.dataset.target, dataRapida.dataset.dataRapida);
      return;
    }
    const temperatura = event.target.closest("[data-temperatura]");
    if (temperatura) {
      applicaTemperatura(temperatura.dataset.temperatura);
      return;
    }
    const tipo = event.target.closest("[data-tipo-data]");
    if (tipo) applicaTipoData(tipo.dataset.tipoData);
  });
  $("ingress-categoria-bovina-apri")?.addEventListener("click", scegliCategoriaBovina);
  $("ingress-anteprima-apri")?.addEventListener("click", apriAnteprimaEtichetta);
  $("ingress-import-incompleto")?.addEventListener("click", () => {
    impostaImportazioneIncompleta(!importazioneIncompleta);
    aggiornaAnteprimaIdentita();
  });
  $("ingress-allevato-apri")?.addEventListener("click", scegliAllevato);
  $("ingress-origine-unica")?.addEventListener("click", scegliOrigineUnica);
  aggiornaLanciPaesi();
  $("btn-ingresso-step-1").addEventListener("click", async () => {
    pulisciErroreIntestazione();
    if (!$("ingress-fornitore").value) {
      $("ingress-header-error").textContent = "Seleziona un fornitore prima di continuare.";
      $("ingress-fornitore-apri").focus();
      return;
    }
    const button = $("btn-ingresso-step-1");
    button.disabled = true;
    try {
      if (await documentoGiaRegistrato()) {
        $("ingress-header-error").textContent = MESSAGGIO_DOCUMENTO_DUPLICATO;
        $("ingress-ddt").focus();
        return;
      }
      mostraStep(2);
    } catch (error) {
      $("ingress-header-error").textContent =
        `Impossibile verificare il documento: ${error.message}`;
    } finally {
      button.disabled = false;
    }
  });
  $("btn-aggiungi-ingresso").addEventListener("click", aggiungiRighe);
  $("btn-aggiungi-filiera")?.addEventListener("click", aggiungiRighe);
  $("btn-continua-filiera")?.addEventListener("click", () => {
    const errore = erroreDatiArticolo();
    if (errore) {
      mostraEsitoArticolo(errore, "error");
      return;
    }
    const richiedeFiliera = categoriaRichiedeIdentitaBovina(categoriaSelezionata)
      || categoriaRichiedeIdentita1337(categoriaSelezionata);
    if (!richiedeFiliera) {
      aggiungiRighe();
      return;
    }
    pulisciEsitoArticolo();
    mostraStep(3);
  });
  $("view-ingresso-merce").querySelectorAll("[data-vai-riepilogo]").forEach((button) => {
    button.addEventListener("click", () => {
      if (righeIngresso.length === 0) {
        mostraEsitoArticolo("Aggiungi almeno un articolo prima di continuare.", "error");
        return;
      }
      aggiornaRiepilogo();
      mostraStep(4);
    });
  });
  $("view-ingresso-merce").querySelectorAll("[data-step-back]").forEach((button) => {
    button.addEventListener("click", () => mostraStep(Number(button.dataset.stepBack)));
  });
  $("ingress-data").addEventListener("change", () => {
    pulisciErroreIntestazione();
    aggiornaRiepilogo();
  });
  $("ingress-fornitore").addEventListener("change", () => {
    pulisciErroreIntestazione();
    aggiornaRiepilogo();
  });
  $("ingress-ddt").addEventListener("input", () => {
    pulisciErroreIntestazione();
    aggiornaRiepilogo();
  });

  $("btn-salva-ingresso").addEventListener("click", async () => {
    if (!$("ingress-fornitore").value || righeIngresso.length === 0) {
      $("ingress-error").classList.remove("success");
      $("ingress-error").textContent = "Completa l'intestazione e aggiungi almeno un articolo.";
      return;
    }
    const button = $("btn-salva-ingresso");
    button.disabled = true;
    $("ingress-error").classList.remove("success");
    $("ingress-error").textContent = "Verifica documento in corso…";
    try {
      if (await documentoGiaRegistrato()) {
        button.disabled = false;
        $("ingress-error").textContent = MESSAGGIO_DOCUMENTO_DUPLICATO;
        return;
      }
      $("ingress-error").textContent = "Salvataggio ingresso in corso…";
      const response = await api("/api/v1/tracciabilita/ingressi", {
        method: "POST",
        body: JSON.stringify({
          data: $("ingress-data").value,
          numero_ddt: $("ingress-ddt").value.trim(),
          fornitore_id: Number($("ingress-fornitore").value),
          righe: righeIngresso.map((riga) => ({
            articolo_id: Number(riga.articoloId),
            quantita: riga.quantita.toFixed(3),
            lotto_fornitore: riga.lottoFornitore,
            origine: riga.origine,
            note_lotto: riga.noteLotto,
            data_scadenza: riga.dataScadenza,
            data_tmc: riga.dataTmc,
            temperatura_ingresso: riga.temperaturaIngresso,
            categoria_bovina: riga.categoriaBovina,
            codice_riferimento: riga.codiceRiferimento,
            bollo_macello: riga.bolloMacello,
            paese_nascita: riga.paeseNascita,
            paese_ingrasso: riga.paeseIngrasso,
            paese_macellazione: riga.paeseMacellazione,
            data_macellazione: riga.dataMacellazione,
            paese_sezionamento: riga.paeseSezionamento,
            bollo_sezionamento: riga.bolloSezionamento,
            importazione_incompleta: Boolean(riga.importazioneIncompleta),
            origine_unica: Boolean(riga.origineUnica),
          })),
        }),
      });
      const codiciLotto = response.lotti.map((lotto) => lotto.codice_lotto).join(", ");
      azzeraIngresso();
      $("ingress-success").classList.add("success");
      $("ingress-success").textContent =
        `Ingresso registrato. Lotti creati: ${codiciLotto}.`;
    } catch (error) {
      button.disabled = false;
      $("ingress-error").textContent = `Impossibile salvare l'ingresso: ${error.message}`;
    }
  });
  $("ingress-data").value = dataLocaleISO();
  aggiornaLanciData();
  $("ingress-fornitore").disabled = true;
  [
    "ingress-categoria-bovina",
    "ingress-data-macellazione",
    "ingress-codice-riferimento",
    "ingress-bollo-macello",
    "ingress-paese-nascita",
    "ingress-paese-ingrasso",
    "ingress-paese-macellazione",
    "ingress-paese-sezionamento",
    "ingress-bollo-sezionamento",
  ].forEach((id) => {
    const campo = $(id);
    if (campo) campo.addEventListener("input", aggiornaAnteprimaIdentita);
    if (campo) campo.addEventListener("change", aggiornaAnteprimaIdentita);
  });
  aggiornaRiepilogo();
  renderCategorie();
  renderArticoli();
  aggiornaCampiBovini();
  aggiornaControlliData();
  aggiornaChipTemperatura();
  ["ingress-data-macellazione", "ingress-data-lotto"].forEach((id) => {
    $(id)?.addEventListener("change", aggiornaChipDate);
  });
  $("ingress-temperatura")?.addEventListener("input", aggiornaChipTemperatura);
}
