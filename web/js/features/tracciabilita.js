import { api, apiGetBlob } from "../api/client.js";
import { classeStatoOperativo, creaBadgeAllergeni } from "../core/badge.js";
import { $, esc } from "../core/dom.js";
import { collegaTastieraQuantita } from "../core/tastiera.js?v=20261220-6";
import { collegaTastieraTesto } from "../core/tastiera-testo.js?v=20261220-2";
import { aggiornaLanciData, collegaModaleData } from "../core/data-modale.js?v=20261220-1";
import { apriModaleLotto, testoLancioArticolo, testoLancioLotto, voceDaArticolo } from "../core/lotto-modale.js?v=20261222-3";
import { apriSceltaModale } from "../core/scelta-modale.js?v=20261207-2";

const RICETTA_MANUALE_ID = "manuale";
let contatoreDataOutput = 0;
let contatoreLottoInput = 0;
let contatoreArticoloOutput = 0;

let articoli = [];
let lotti = [];
let lottiDisponibili = [];
let dipendenti = [];
let ricette = [];
let lottiCaricati = false;
let cronologiaDettaglio = [];
let dettaglioCorrente = null;

function dataLocaleISO() {
  const oggi = new Date();
  return `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, "0")}-${String(oggi.getDate()).padStart(2, "0")}`;
}

function formattaData(value) {
  if (!value) return "—";
  const data = String(value).slice(0, 10);
  const parsed = new Date(`${data}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? data : parsed.toLocaleDateString("it-IT");
}

function formattaQuantita(value, unita = "") {
  const numero = Number(value);
  const quantita = Number.isFinite(numero)
    ? new Intl.NumberFormat("it-IT", { maximumFractionDigits: 3 }).format(numero)
    : String(value ?? "—");
  return unita ? `${quantita} ${unita}` : quantita;
}

function impostaMessaggio(id, messaggio = "", successo = false) {
  const elemento = $(id);
  elemento.textContent = messaggio;
  elemento.classList.toggle("success", successo);
}

function creaOpzione(value, label) {
  const option = document.createElement("option");
  option.value = String(value);
  option.textContent = label;
  return option;
}

function articoliAttivi() {
  return articoli.filter((articolo) => articolo.attivo);
}

function etichettaArticolo(articolo, mostraCategoria = false) {
  const codice = articolo.codice ? ` · ${articolo.codice}` : "";
  const categoria = mostraCategoria && articolo.categoria?.trim()
    ? ` · ${articolo.categoria.trim()}`
    : "";
  return `${articolo.nome}${codice} (${articolo.unita_misura})${categoria}`;
}

function riempiSelectArticoli(select) {
  const selected = select.value;
  select.replaceChildren(creaOpzione("", "Seleziona articolo"));
  articoliAttivi().forEach((articolo) => {
    select.appendChild(creaOpzione(articolo.id, etichettaArticolo(articolo)));
  });
  select.value = selected;
}

function normalizzaCategoria(value) {
  return String(value ?? "").trim().toLocaleLowerCase("it");
}

function categoriaDelLotto(lotto) {
  const diretta = String(lotto?.categoria ?? "").trim();
  if (diretta) return diretta;
  const articolo = articoli.find((item) => String(item.id) === String(lotto?.articolo_id));
  return String(articolo?.categoria ?? "").trim();
}

function etichetteCategorieInput() {
  const etichette = new Map();
  document.querySelectorAll('#trace-work-inputs select[data-field="lotto_id"]').forEach((select) => {
    if (!select.value) return;
    const lotto = lottiDisponibili.find((item) => String(item.id) === select.value);
    const categoria = categoriaDelLotto(lotto);
    if (!categoria) return;
    const chiave = normalizzaCategoria(categoria);
    if (!etichette.has(chiave)) etichette.set(chiave, categoria);
  });
  return etichette;
}

function idArticoloRicettaSelezionata() {
  const ricetta = ricette.find((item) => String(item.id) === $("trace-work-recipe").value);
  return ricetta ? String(ricetta.articolo_id) : "";
}

function articoliPropostiInOutput() {
  const categorie = etichetteCategorieInput();
  const ricettaId = idArticoloRicettaSelezionata();
  const attivi = articoliAttivi();
  if (!categorie.size) return attivi;
  return attivi.filter((articolo) => (
    categorie.has(normalizzaCategoria(articolo.categoria))
    || (ricettaId && String(articolo.id) === ricettaId)
  ));
}

function fraseCategorie(nomi) {
  if (nomi.length <= 1) return `della categoria ${nomi[0] || ""}`.trim();
  if (nomi.length === 2) return `delle categorie ${nomi[0]} e ${nomi[1]}`;
  return `delle categorie ${nomi.slice(0, -1).join(", ")} e ${nomi.at(-1)}`;
}

function aggiornaAiutoOutput() {
  const help = $("trace-work-output-help");
  if (!help) return;
  const nomi = [...etichetteCategorieInput().values()];
  if (!nomi.length) {
    help.textContent = "Seleziona un lotto in input: in output compariranno gli articoli della stessa categoria.";
    return;
  }
  const proposti = articoliPropostiInOutput();
  const base = proposti.length
    ? `In output sono proposti gli articoli ${fraseCategorie(nomi)}.`
    : `Nessun articolo attivo ${fraseCategorie(nomi)}.`;
  const bovino = nomi.some((nome) => nome === "Vitello" || nome === "Bovino");
  help.textContent = bovino
    ? `${base} Denominazione e origine del bovino si copiano dai lotti in input.`
    : base;
}

function riempiSelectArticoliOutput(select) {
  const selected = select.value;
  const categorie = etichetteCategorieInput();
  const proposti = articoliPropostiInOutput();
  const mostraCategoria = categorie.size > 1;
  select.replaceChildren(creaOpzione(
    "",
    categorie.size ? "Seleziona articolo della stessa categoria" : "Seleziona articolo",
  ));
  proposti.forEach((articolo) => {
    select.appendChild(creaOpzione(articolo.id, etichettaArticolo(articolo, mostraCategoria)));
  });
  select.value = proposti.some((articolo) => String(articolo.id) === selected) ? selected : "";
  aggiornaLancioArticolo(select);
}

function articoloDaSelect(select) {
  const id = select?.value;
  if (!id) return null;
  return articoli.find((articolo) => String(articolo.id) === String(id)) || null;
}

function aggiornaLancioArticolo(select) {
  if (!select?.id) return;
  const lancio = document.getElementById(`${select.id}-apri`);
  if (!lancio) return;
  const articolo = articoloDaSelect(select);
  const mostraCategoria = etichetteCategorieInput().size > 1;
  lancio.textContent = articolo
    ? testoLancioArticolo(articolo, mostraCategoria)
    : (etichetteCategorieInput().size ? "Seleziona articolo della stessa categoria" : "Seleziona articolo");
  lancio.dataset.vuoto = String(!articolo);
  const banco = modalitaBanco();
  select.tabIndex = banco ? -1 : 0;
  if (banco) select.setAttribute("aria-hidden", "true");
  else select.removeAttribute("aria-hidden");
}

function creaLancioArticolo(select) {
  contatoreArticoloOutput += 1;
  select.id = `trace-work-output-articolo-${contatoreArticoloOutput}`;
  const lancio = document.createElement("button");
  lancio.type = "button";
  lancio.id = `${select.id}-apri`;
  lancio.className = "scelta-lancio articolo-lancio";
  lancio.dataset.vuoto = "true";
  lancio.setAttribute("aria-haspopup", "dialog");
  lancio.textContent = "Seleziona articolo";
  lancio.addEventListener("click", () => {
    scegliArticoloBanco(select);
  });
  return lancio;
}

async function scegliArticoloBanco(select) {
  if (!modalitaBanco() || !select) return;
  const categorie = etichetteCategorieInput();
  const mostraCategoria = categorie.size > 1;
  const scelta = await apriModaleLotto({
    titolo: "Articolo prodotto",
    aiuto: categorie.size
      ? "Tocca un articolo della stessa categoria dei lotti in input."
      : "Tocca un articolo per sceglierlo.",
    vuoto: "Nessun articolo disponibile.",
    nomeElenco: "articoli",
    voci: articoliPropostiInOutput().map((articolo) => voceDaArticolo(articolo, mostraCategoria)),
    selezionatoId: select.value,
  });
  if (!scelta.confermata || !scelta.id) return;
  select.value = scelta.id;
  aggiornaLancioArticolo(select);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function aggiornaOutputPerCategoriaInput() {
  document.querySelectorAll('#trace-work-outputs select[data-field="articolo_id"]')
    .forEach(riempiSelectArticoliOutput);
  aggiornaAiutoOutput();
}

function riempiSelectLotti(select) {
  const selected = select.value;
  const lottiFefo = lottiFefoPerArticolo();

  select.replaceChildren(creaOpzione("", "Seleziona lotto (FEFO)"));
  lottiFefo.forEach((lotto) => {
    const dataTipo = lotto.data_scadenza ? "Scadenza" : lotto.data_tmc ? "TMC" : "";
    const dataValore = lotto.data_scadenza || lotto.data_tmc;
    const scadenza = dataValore
      ? ` · ${dataTipo}: ${formattaData(dataValore)}${lotto.data_tmc && String(lotto.data_tmc).slice(0, 10) < dataLocaleISO() ? " (superato, richiede conferma)" : ""}`
      : " · senza scadenza";
    select.appendChild(creaOpzione(
      lotto.id,
      `${lotto.codice_lotto} · ${lotto.articolo}${lotto.categoria ? ` · ${lotto.categoria}` : ""} — disponibili ${formattaQuantita(lotto.quantita_disponibile, lotto.unita_misura)}${scadenza}`,
    ));
  });
  select.value = lottiFefo.some((lotto) => String(lotto.id) === selected)
    ? selected
    : String(lottiFefo[0]?.id ?? "");
  aggiornaLancioLotto(select);
}

function lottoDaSelect(select) {
  const id = select?.value;
  if (!id) return null;
  return lottiDisponibili.find((lotto) => String(lotto.id) === String(id)) || null;
}

function aggiornaLancioLotto(select) {
  if (!select?.id) return;
  const lancio = document.getElementById(`${select.id}-apri`);
  if (!lancio) return;
  const lotto = lottoDaSelect(select);
  lancio.textContent = testoLancioLotto(lotto, dataLocaleISO());
  lancio.dataset.vuoto = String(!lotto);
  const banco = modalitaBanco();
  select.tabIndex = banco ? -1 : 0;
  if (banco) select.setAttribute("aria-hidden", "true");
  else select.removeAttribute("aria-hidden");
}

function creaLancioLotto(select) {
  contatoreLottoInput += 1;
  select.id = `trace-work-input-lotto-${contatoreLottoInput}`;
  const lancio = document.createElement("button");
  lancio.type = "button";
  lancio.id = `${select.id}-apri`;
  lancio.className = "scelta-lancio lotto-lancio";
  lancio.dataset.vuoto = "true";
  lancio.setAttribute("aria-haspopup", "dialog");
  lancio.textContent = "Seleziona lotto";
  lancio.addEventListener("click", () => {
    scegliLottoBanco(select);
  });
  return lancio;
}

async function scegliLottoBanco(select) {
  if (!modalitaBanco() || !select) return;
  const scelta = await apriModaleLotto({
    titolo: "Lotto da consumare",
    lotti: lottiFefoPerArticolo(),
    selezionatoId: select.value,
    oggi: dataLocaleISO(),
  });
  if (!scelta.confermata || !scelta.id) return;
  select.value = scelta.id;
  aggiornaLancioLotto(select);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function lottiFefoPerArticolo(articoloId = null) {
  const articoliInput = new Set(
    articoli
      .filter((articolo) => articolo.utilizzabile_come_input)
      .map((articolo) => String(articolo.id)),
  );
  return lottiDisponibili
    .filter((lotto) => {
      const scadenza = lotto.data_scadenza ? String(lotto.data_scadenza).slice(0, 10) : "";
      return Number(lotto.quantita_disponibile) > 0
        && articoliInput.has(String(lotto.articolo_id))
        && (articoloId === null || String(lotto.articolo_id) === String(articoloId))
        && (!scadenza || scadenza >= dataLocaleISO());
    })
    .sort((a, b) => {
      const dataA = String(a.data_scadenza || a.data_tmc || "").slice(0, 10);
      const dataB = String(b.data_scadenza || b.data_tmc || "").slice(0, 10);
      if (!dataA && dataB) return 1;
      if (dataA && !dataB) return -1;
      return dataA.localeCompare(dataB)
        || String(a.data_creazione ?? "").localeCompare(String(b.data_creazione ?? ""))
        || Number(a.id) - Number(b.id);
    });
}

function nomeDipendente(dipendente) {
  return [dipendente?.nome, dipendente?.cognome].filter(Boolean).join(" ");
}

function operatoreLogin() {
  const idSessione = document.body.dataset.dipendenteId || "";
  if (idSessione) {
    const dipendente = dipendenti.find((item) => String(item.id) === idSessione);
    return {
      id: idSessione,
      nome: nomeDipendente(dipendente) || document.body.dataset.nomeOperatore || $("user-email").textContent.trim(),
    };
  }
  const email = ($("user-email").textContent || "").trim().toLocaleLowerCase("it");
  const dipendente = email
    ? dipendenti.find((item) => String(item.email || "").trim().toLocaleLowerCase("it") === email)
    : null;
  if (dipendente) {
    return { id: String(dipendente.id), nome: nomeDipendente(dipendente) };
  }
  return { id: "", nome: $("user-email").textContent.trim() };
}

function aggiornaOperatoreLogin() {
  const campo = $("trace-work-operator");
  const operatore = operatoreLogin();
  campo.dataset.operatoreId = operatore.id;
  campo.value = operatore.nome;
}

function aggiornaSelettoriRighe() {
  document.querySelectorAll('.trace-line select[data-field="lotto_id"]').forEach(riempiSelectLotti);
  aggiornaOutputPerCategoriaInput();
  aggiornaOperatoreLogin();
}

function modalitaBanco() {
  return document.body.dataset.modalita === "banco";
}

function aggiornaLancioRicetta() {
  const pulsante = $("trace-work-recipe-apri");
  if (!pulsante) return;
  const select = $("trace-work-recipe");
  const testo = select.selectedOptions[0]?.textContent?.trim() || "Lavorazione manuale";
  pulsante.textContent = testo;
  pulsante.dataset.vuoto = String(!select.value);
  const banco = modalitaBanco();
  select.tabIndex = banco ? -1 : 0;
  if (banco) select.setAttribute("aria-hidden", "true");
  else select.removeAttribute("aria-hidden");
}

function aggiornaControlliRicetta() {
  const haRicetta = Boolean($("trace-work-recipe").value);
  $("trace-work-target-quantity-label").hidden = !haRicetta;
  $("btn-trace-apply-recipe").hidden = !haRicetta;
  $("trace-recipe-controls").classList.toggle("con-ricetta", haRicetta);
  aggiornaLancioRicetta();
}

async function scegliRicettaBanco() {
  if (!modalitaBanco()) return;
  const scelta = await apriSceltaModale({
    titolo: "Ricetta",
    frequenzaChiave: "ricette-lavorazione",
    elementi: [
      { id: RICETTA_MANUALE_ID, etichetta: "Lavorazione manuale" },
      ...ricette
        .filter((ricetta) => ricetta.attiva)
        .map((ricetta) => ({
          id: String(ricetta.id),
          etichetta: ricetta.nome,
        })),
    ],
  });
  if (!scelta.confermata || !scelta.id) return;
  const select = $("trace-work-recipe");
  select.value = scelta.id === RICETTA_MANUALE_ID ? "" : scelta.id;
  select.dispatchEvent(new Event("change"));
  aggiornaLancioRicetta();
}

function riempiSelectRicette() {
  const select = $("trace-work-recipe");
  const selected = select.value;
  select.replaceChildren(creaOpzione("", "Lavorazione manuale"));
  ricette
    .filter((ricetta) => ricetta.attiva)
    .forEach((ricetta) => select.appendChild(creaOpzione(ricetta.id, ricetta.nome)));
  select.value = selected;
  aggiornaControlliRicetta();
}

function renderRicette() {
  const tbody = $("trace-recipes-tbody");
  const canManage = document.body.dataset.role === "admin";
  $("btn-trace-recipe-new").hidden = !canManage;
  tbody.replaceChildren();
  if (!ricette.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.className = "empty";
    cell.textContent = "Nessuna ricetta configurata.";
    row.appendChild(cell);
    tbody.appendChild(row);
    riempiSelectRicette();
    return;
  }

  ricette.forEach((ricetta) => {
    const row = document.createElement("tr");
    const ingredienti = ricetta.ingredienti.map((ingrediente) => {
      const valore = ingrediente.tipo_quantita === "percentuale"
        ? `${ingrediente.valore}%`
        : `${ingrediente.valore} ${ingrediente.unita_misura}/kg`;
      return `${ingrediente.articolo_nome}: ${valore}${ingrediente.obbligatorio ? "" : " (facoltativo)"}`;
    }).join(", ");
    const values = [
      ricetta.nome,
      `${ricetta.articolo_nome} (${ricetta.unita_misura})`,
      `${ricetta.resa_attesa} / ${ricetta.scarto_atteso} ${ricetta.unita_misura}`,
      ingredienti || "Nessun ingrediente",
    ];
    values.forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.appendChild(cell);
    });
    const allergeni = document.createElement("td");
    if (ricetta.allergeni.length) allergeni.appendChild(creaBadgeAllergeni(ricetta.allergeni));
    else allergeni.textContent = "Nessuno indicato";
    row.appendChild(allergeni);
    const stato = document.createElement("td");
    const statoBadge = document.createElement("span");
    statoBadge.className = classeStatoOperativo(ricetta.attiva ? "Attiva" : "Disattivata");
    statoBadge.textContent = ricetta.attiva ? "Attiva" : "Disattivata";
    stato.appendChild(statoBadge);
    row.appendChild(stato);

    const actions = document.createElement("td");
    if (canManage) {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn ghost trace-recipe-edit";
      edit.dataset.recipeId = String(ricetta.id);
      edit.textContent = "Modifica";
      actions.appendChild(edit);
    } else {
      actions.textContent = "Sola lettura";
    }
    row.appendChild(actions);
    tbody.appendChild(row);
  });
  riempiSelectRicette();
}

function aggiungiIngredienteRicetta(ingrediente = null) {
  const row = document.createElement("div");
  row.className = "trace-recipe-ingredient-row";

  const articleLabel = document.createElement("label");
  articleLabel.textContent = "Articolo ingrediente";
  const articleSelect = document.createElement("select");
  articleSelect.dataset.field = "articolo_id";
  articleSelect.required = true;
  articleSelect.appendChild(creaOpzione("", "Seleziona ingrediente"));
  articoliAttivi()
    .filter((articolo) => articolo.utilizzabile_come_input)
    .forEach((articolo) => articleSelect.appendChild(creaOpzione(
      articolo.id,
      `${articolo.nome}${articolo.codice ? ` · ${articolo.codice}` : ""} (${articolo.unita_misura})`,
    )));
  articleSelect.value = String(ingrediente?.articolo_id ?? "");
  articleLabel.appendChild(articleSelect);
  row.appendChild(articleLabel);

  const typeLabel = document.createElement("label");
  typeLabel.textContent = "Tipo quantità";
  const typeSelect = document.createElement("select");
  typeSelect.dataset.field = "tipo_quantita";
  typeSelect.appendChild(creaOpzione("quantita", "Quantità per kg prodotto"));
  typeSelect.appendChild(creaOpzione("percentuale", "Percentuale"));
  typeSelect.value = ingrediente?.tipo_quantita ?? "quantita";
  typeLabel.appendChild(typeSelect);
  row.appendChild(typeLabel);

  const valueLabel = document.createElement("label");
  valueLabel.textContent = "Valore";
  const valueInput = document.createElement("input");
  valueInput.dataset.field = "valore";
  valueInput.type = "number";
  valueInput.min = "0.001";
  valueInput.step = "0.001";
  valueInput.inputMode = "decimal";
  valueInput.required = true;
  valueInput.value = String(ingrediente?.valore ?? "");
  typeSelect.addEventListener("change", () => {
    if (typeSelect.value === "percentuale") {
      valueInput.max = "100";
    } else {
      valueInput.removeAttribute("max");
    }
  });
  typeSelect.dispatchEvent(new Event("change"));
  valueLabel.appendChild(valueInput);
  row.appendChild(valueLabel);

  const requiredLabel = document.createElement("label");
  requiredLabel.className = "trace-recipe-ingredient-required";
  const requiredInput = document.createElement("input");
  requiredInput.dataset.field = "obbligatorio";
  requiredInput.type = "checkbox";
  requiredInput.checked = ingrediente?.obbligatorio ?? true;
  requiredLabel.append(requiredInput, document.createTextNode("Obbligatorio"));
  row.appendChild(requiredLabel);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn danger";
  remove.textContent = "Rimuovi";
  remove.setAttribute("aria-label", "Rimuovi ingrediente");
  remove.addEventListener("click", () => row.remove());
  row.appendChild(remove);
  $("trace-recipe-ingredients").appendChild(row);
}

function resetFormRicetta() {
  $("trace-recipe-form").reset();
  $("trace-recipe-id").value = "";
  $("trace-recipe-scrap").value = "0";
  $("trace-recipe-active").checked = true;
  $("trace-recipe-form-title").textContent = "Nuova ricetta";
  $("btn-trace-recipe-save").textContent = "Salva ricetta";
  $("trace-recipe-ingredients").replaceChildren();
  impostaMessaggio("trace-recipe-form-error");
}

function apriFormRicetta(ricetta = null) {
  resetFormRicetta();
  if (ricetta) {
    $("trace-recipe-id").value = String(ricetta.id);
    $("trace-recipe-name").value = ricetta.nome;
    $("trace-recipe-product").value = String(ricetta.articolo_id);
    $("trace-recipe-yield").value = String(ricetta.resa_attesa);
    $("trace-recipe-scrap").value = String(ricetta.scarto_atteso);
    $("trace-recipe-life").value = ricetta.giorni_vita ?? "";
    $("trace-recipe-storage").value = ricetta.istruzioni_conservazione ?? "";
    $("trace-recipe-cooking").value = ricetta.istruzioni_cottura ?? "";
    $("trace-recipe-active").checked = ricetta.attiva;
    $("trace-recipe-form-title").textContent = `Modifica ricetta: ${ricetta.nome}`;
    $("btn-trace-recipe-save").textContent = "Salva modifiche";
    document.querySelectorAll('input[name="trace-recipe-allergen"]').forEach((input) => {
      input.checked = ricetta.allergeni.includes(input.value);
    });
    ricetta.ingredienti.forEach(aggiungiIngredienteRicetta);
  }
  $("trace-recipe-form").hidden = false;
  $("trace-recipe-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function aggiornaRicette() {
  ricette = await api("/api/v1/ricette");
  renderRicette();
}

function configuraFormRicette() {
  riempiSelectArticoli($("trace-recipe-product"));
  $("trace-recipes-tbody").addEventListener("click", (event) => {
    const button = event.target.closest(".trace-recipe-edit");
    if (!button) return;
    const ricetta = ricette.find((item) => String(item.id) === button.dataset.recipeId);
    if (ricetta) apriFormRicetta(ricetta);
  });
  $("btn-trace-recipe-new").addEventListener("click", () => apriFormRicetta());
  $("btn-trace-recipe-add-ingredient").addEventListener("click", () => aggiungiIngredienteRicetta());
  $("btn-trace-recipe-cancel").addEventListener("click", () => {
    $("trace-recipe-form").hidden = true;
    resetFormRicetta();
  });
  $("trace-recipe-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    impostaMessaggio("trace-recipe-form-error");
    const ingredienti = [...$("trace-recipe-ingredients").querySelectorAll(".trace-recipe-ingredient-row")];
    const articoloIds = ingredienti.map((row) => row.querySelector('[data-field="articolo_id"]').value);
    if (articoloIds.includes("")) {
      impostaMessaggio("trace-recipe-form-error", "Seleziona un articolo per ogni ingrediente.");
      return;
    }
    if (new Set(articoloIds).size !== articoloIds.length) {
      impostaMessaggio("trace-recipe-form-error", "Ogni articolo può comparire una sola volta nella ricetta.");
      return;
    }
    const payload = {
      nome: $("trace-recipe-name").value.trim(),
      articolo_id: Number($("trace-recipe-product").value),
      resa_attesa: $("trace-recipe-yield").value,
      scarto_atteso: $("trace-recipe-scrap").value,
      ingredienti: ingredienti.map((row) => ({
        articolo_id: Number(row.querySelector('[data-field="articolo_id"]').value),
        tipo_quantita: row.querySelector('[data-field="tipo_quantita"]').value,
        valore: row.querySelector('[data-field="valore"]').value,
        obbligatorio: row.querySelector('[data-field="obbligatorio"]').checked,
      })),
      allergeni: [...document.querySelectorAll('input[name="trace-recipe-allergen"]:checked')]
        .map((input) => input.value),
      giorni_vita: $("trace-recipe-life").value ? Number($("trace-recipe-life").value) : null,
      istruzioni_conservazione: $("trace-recipe-storage").value.trim() || null,
      istruzioni_cottura: $("trace-recipe-cooking").value.trim() || null,
    };
    const recipeId = $("trace-recipe-id").value;
    if (recipeId) payload.attiva = $("trace-recipe-active").checked;

    const saveButton = $("btn-trace-recipe-save");
    impostaMessaggio("trace-recipes-error");
    saveButton.disabled = true;
    try {
      await api(
        recipeId ? `/api/v1/ricette/${encodeURIComponent(recipeId)}` : "/api/v1/ricette",
        {
          method: recipeId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        },
      );
      $("trace-recipe-form").hidden = true;
      resetFormRicetta();
      try {
        await aggiornaRicette();
        impostaMessaggio("trace-recipes-error", "Ricetta salvata.", true);
      } catch (error) {
        impostaMessaggio(
          "trace-recipes-error",
          `Ricetta salvata, ma impossibile aggiornare l'elenco: ${error.message}`,
        );
      }
    } catch (error) {
      impostaMessaggio("trace-recipe-form-error", `Impossibile salvare la ricetta: ${error.message}`);
    } finally {
      saveButton.disabled = false;
    }
  });
}

function unitaQuantitaRiga(row) {
  const scelta = row.querySelector('[data-field="unita_misura"]');
  if (scelta?.value) return scelta.value;
  const lottoId = row.querySelector('[data-field="lotto_id"]')?.value;
  if (lottoId) {
    return lottiDisponibili.find((lotto) => String(lotto.id) === lottoId)?.unita_misura || "kg";
  }
  const articoloId = row.querySelector('[data-field="articolo_id"]')?.value;
  if (articoloId) {
    return articoli.find((articolo) => String(articolo.id) === articoloId)?.unita_misura || "kg";
  }
  return "kg";
}

function unitaProdottoRicetta() {
  const articolo = articoli.find((item) => String(item.id) === $("trace-recipe-product").value);
  return articolo?.unita_misura || "kg";
}

function aggiornaPulsantiTipoData(row) {
  const select = row?.querySelector('[data-field="tipo_data"]');
  if (!select) return;
  row.querySelectorAll("[data-tipo-data]").forEach((tasto) => {
    tasto.setAttribute("aria-pressed", String(tasto.dataset.tipoData === select.value));
  });
}

function creaPulsantiTipoData(select) {
  const gruppo = document.createElement("div");
  gruppo.className = "ingresso-segmenti trace-tipo-data";
  gruppo.setAttribute("role", "radiogroup");
  gruppo.setAttribute("aria-label", "Tipo di data");
  [
    { value: "", label: "Nessuna data" },
    { value: "scadenza", label: "Scadenza" },
    { value: "tmc", label: "TMC" },
  ].forEach((voce) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "ingresso-chip ingresso-segmento";
    tasto.dataset.tipoData = voce.value;
    tasto.textContent = voce.label;
    tasto.setAttribute("aria-pressed", String(voce.value === select.value));
    gruppo.appendChild(tasto);
  });
  return gruppo;
}

function creaLancioDataOutput(input) {
  contatoreDataOutput += 1;
  input.id = `trace-work-output-data-${contatoreDataOutput}`;
  const lancio = document.createElement("button");
  lancio.type = "button";
  lancio.id = `${input.id}-apri`;
  lancio.className = "scelta-lancio data-lancio";
  lancio.dataset.vuoto = "true";
  lancio.setAttribute("aria-haspopup", "dialog");
  lancio.textContent = "Seleziona data";
  return lancio;
}

function collegaDateOutput(row) {
  row.querySelectorAll('input[data-field="data"][id]').forEach((input) => {
    collegaModaleData(input, {
      titolo: "Data prodotto",
      profilo: "futuro",
      obbligatoria: false,
    });
  });
}

function creaRiga(containerId, fields, selectOptions, removeLabel) {
  const row = document.createElement("div");
  row.className = "trace-line";
  if (containerId === "trace-work-scraps") row.classList.add("trace-line-scrap");
  const outputCompatto = containerId === "trace-work-outputs";
  const rigaPrincipale = outputCompatto ? document.createElement("div") : null;
  const rigaDettagli = outputCompatto ? document.createElement("div") : null;
  if (outputCompatto) {
    row.classList.add("trace-line-output");
    rigaPrincipale.className = "trace-output-riga trace-output-principale";
    rigaDettagli.className = "trace-output-riga trace-output-dettagli";
  }

  fields.forEach((field) => {
    const label = document.createElement("label");
    label.className = `trace-campo trace-campo-${field.name}`;
    label.textContent = field.label;
    const input = document.createElement(field.options ? "select" : "input");
    input.dataset.field = field.name;
    input.required = field.required !== false;
    if (field.options) {
      field.options.forEach((option) => input.appendChild(creaOpzione(option.value, option.label)));
    } else {
      input.type = field.type || "number";
      if (input.type === "number") {
        input.min = field.min || "0.001";
        input.step = field.step || "0.001";
        input.inputMode = "decimal";
      }
      if (field.value !== undefined) input.value = field.value;
      if (field.name === "quantita" && input.type === "number") {
        collegaTastieraQuantita(input, { unita: () => unitaQuantitaRiga(row) });
      }
      if (field.name === "origine" && input.type === "text") {
        input.maxLength = 120;
        input.autocomplete = "off";
        collegaTastieraTesto(input, {
          titolo: "Origine dichiarata",
          segnaposto: "Origine non bovina",
          chiaveRecenti: "gestlab-origini-output-recenti",
          spazio: true,
        });
      }
    }
    label.appendChild(input);
    if (field.name === "lotto_id") label.appendChild(creaLancioLotto(input));
    if (field.name === "articolo_id" && outputCompatto) {
      label.appendChild(creaLancioArticolo(input));
    }
    if (field.name === "tipo_data") label.appendChild(creaPulsantiTipoData(input));
    if (field.name === "data" && field.type === "date" && outputCompatto) {
      label.appendChild(creaLancioDataOutput(input));
    }
    if (outputCompatto) {
      if (field.name === "articolo_id" || field.name === "quantita") rigaPrincipale.appendChild(label);
      else rigaDettagli.appendChild(label);
    } else {
      row.appendChild(label);
    }
  });

  if (selectOptions) {
    const select = row.querySelector("select[data-field]");
    if (select) selectOptions(select);
  }

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn danger";
  remove.textContent = "Rimuovi";
  remove.setAttribute("aria-label", removeLabel);
  remove.addEventListener("click", () => row.remove());
  if (outputCompatto) {
    rigaPrincipale.appendChild(remove);
    row.append(rigaPrincipale, rigaDettagli);
  } else {
    row.appendChild(remove);
  }
  $(containerId).appendChild(row);
  if (outputCompatto) collegaDateOutput(row);
  return row;
}

function aggiungiRigaInput() {
  creaRiga(
    "trace-work-inputs",
    [
      {
        name: "lotto_id",
        label: "Lotto da consumare",
        options: [{ value: "", label: "Seleziona lotto" }],
      },
      { name: "quantita", label: "Quantità da consumare" },
    ],
    riempiSelectLotti,
    "Rimuovi lotto input",
  );
  aggiornaOutputPerCategoriaInput();
}

function arrotondaQuantita(value) {
  return Math.max(0.001, Math.round(value * 1000) / 1000);
}

function selezionaRicetta(ricetta, targetQuantity) {
  const inputContainer = $("trace-work-inputs");
  const outputContainer = $("trace-work-outputs");
  inputContainer.replaceChildren();
  outputContainer.replaceChildren();
  $("trace-work-confirm-weights").checked = false;

  const quantitaProdotto = Number(targetQuantity);
  const mancanti = [];
  ricetta.ingredienti.forEach((ingrediente) => {
    const quantitaAttesa = ingrediente.tipo_quantita === "percentuale"
      ? quantitaProdotto * Number(ingrediente.valore) / 100
      : quantitaProdotto * Number(ingrediente.valore);
    let daAllocare = arrotondaQuantita(quantitaAttesa);
    const lotti = lottiFefoPerArticolo(ingrediente.articolo_id);
    lotti.forEach((lotto) => {
      if (daAllocare <= 0) return;
      const allocata = Math.min(daAllocare, Number(lotto.quantita_disponibile));
      const quantita = Math.round(allocata * 1000) / 1000;
      if (quantita <= 0) return;
      const descrizione = `${ingrediente.articolo_nome}${ingrediente.obbligatorio ? "" : " (facoltativo)"} · previsto ${formattaQuantita(quantitaAttesa, ingrediente.unita_misura)}`;
      const row = creaRiga(
        "trace-work-inputs",
        [
          {
            name: "lotto_id",
            label: `Lotto FEFO — ${descrizione}`,
            options: [{ value: "", label: "Seleziona lotto" }],
          },
          {
            name: "quantita",
            label: `Quantità reale (${ingrediente.unita_misura})`,
            value: quantita.toFixed(3),
          },
        ],
        riempiSelectLotti,
        "Rimuovi lotto input",
      );
      const selectLotto = row.querySelector('[data-field="lotto_id"]');
      selectLotto.value = String(lotto.id);
      aggiornaLancioLotto(selectLotto);
      daAllocare = Math.max(0, Math.round((daAllocare - quantita) * 1000) / 1000);
    });
    if (daAllocare > 0) {
      mancanti.push(`${ingrediente.articolo_nome}: ${formattaQuantita(daAllocare, ingrediente.unita_misura)}`);
    }
  });

  const outputRow = creaRiga(
    "trace-work-outputs",
    [
      {
        name: "articolo_id",
        label: "Articolo prodotto",
        options: [{ value: "", label: "Seleziona articolo" }],
      },
      { name: "quantita", label: `Quantità (${ricetta.unita_misura})`, value: quantitaProdotto.toFixed(3) },
      {
        name: "tipo_data",
        label: "Tipo di data",
        required: false,
        options: [
          { value: "", label: "Nessuna data" },
          { value: "scadenza", label: "Scadenza" },
          { value: "tmc", label: "TMC" },
        ],
      },
      { name: "data", label: "Data", type: "date", required: false },
      { name: "origine", label: "Origine (non bovina)", type: "text", required: false },
    ],
    (select) => riempiSelectArticoliOutput(select),
    "Rimuovi prodotto output",
  );
  const selectArticolo = outputRow.querySelector('[data-field="articolo_id"]');
  selectArticolo.value = String(ricetta.articolo_id);
  aggiornaLancioArticolo(selectArticolo);
  aggiornaAiutoOutput();

  const aiuto = [
    "Le quantità precompilate sono stime della ricetta: correggi input e prodotto con i pesi reali prima di confermare.",
    mancanti.length ? `Disponibilità FEFO insufficiente per: ${mancanti.join("; ")}.` : "",
    ricetta.ingredienti.some((ingrediente) => !ingrediente.obbligatorio)
      ? "Gli ingredienti facoltativi non usati vanno rimossi."
      : "",
  ].filter(Boolean).join(" ");
  const help = $("trace-work-recipe-help");
  help.textContent = aiuto;
  help.hidden = !aiuto;
}

function valoreCampoRiga(row, field) {
  return row.querySelector(`[data-field="${field}"]`)?.value.trim() ?? "";
}

function righeCompilate(containerId, campi) {
  return [...$(containerId).querySelectorAll(".trace-line")]
    .map((row) => {
      const valori = {};
      campi.forEach((campo) => {
        valori[campo] = valoreCampoRiga(row, campo);
      });
      return valori;
    })
    .filter((riga) => campi.some((campo) => riga[campo]));
}

function testoScelta(numero, singolare, plurale) {
  return `${numero} ${numero === 1 ? singolare : plurale}`;
}

function arrotondaMilli(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

function datiBilancioLavorazione() {
  const input = leggiRighe("trace-work-inputs", ["lotto_id", "quantita"]).map((riga) => {
    const lotto = lottiDisponibili.find((item) => String(item.id) === String(riga.lotto_id));
    return { quantita: riga.quantita, unita: lotto?.unita_misura || "" };
  });
  const output = leggiRighe(
    "trace-work-outputs",
    ["articolo_id", "quantita", "tipo_data", "data", "origine"],
  ).map((riga) => {
    const articolo = articoli.find((item) => String(item.id) === String(riga.articolo_id));
    return { quantita: riga.quantita, unita: articolo?.unita_misura || "" };
  });
  const scarti = leggiRighe("trace-work-scraps", ["descrizione", "quantita", "unita_misura"]).map((riga) => ({
    quantita: riga.quantita,
    unita: riga.unita_misura,
  }));
  return { input, output, scarti };
}

function messaggioBilancioMassa(input, output, scarti) {
  const voci = [
    ...input.map((riga) => ({ ...riga, segno: 1 })),
    ...output.map((riga) => ({ ...riga, segno: -1 })),
    ...scarti.map((riga) => ({ ...riga, segno: -1 })),
  ].filter((voce) => {
    const quantita = Number(voce.quantita);
    return Number.isFinite(quantita) && quantita > 0;
  });
  if (!voci.length) return "";
  if (voci.some((voce) => !String(voce.unita ?? "").trim())) {
    return "Unità di misura mancante: non è possibile verificare che input, output e scarti quadrino.";
  }
  const totali = new Map();
  voci.forEach((voce) => {
    const unita = String(voce.unita).trim();
    const chiave = unita.toLocaleLowerCase("it");
    const corrente = totali.get(chiave) || { unita, quantita: 0 };
    corrente.quantita += Number(voce.quantita) * voce.segno;
    totali.set(chiave, corrente);
  });
  const parti = [];
  [...totali.keys()].sort().forEach((chiave) => {
    const { unita, quantita } = totali.get(chiave);
    const delta = arrotondaMilli(quantita);
    if (delta === 0) return;
    if (delta > 0) {
      parti.push(
        `mancano ${formattaQuantita(delta, unita)} tra prodotti in output e scarti rispetto alla quantità consumata`,
      );
    } else {
      parti.push(
        `prodotti e scarti superano la quantità consumata di ${formattaQuantita(-delta, unita)}`,
      );
    }
  });
  if (!parti.length) return "";
  const testo = parti.join("; ");
  return `${testo.charAt(0).toLocaleUpperCase("it")}${testo.slice(1)}. Registra lo scarto oppure correggi le quantità.`;
}

function passoTreVisibile() {
  const panel = document.querySelector('[data-trace-work-panel="3"]');
  return Boolean(panel && !panel.hidden);
}

function aggiornaAvvisoBilancio() {
  const { input, output, scarti } = datiBilancioLavorazione();
  const messaggio = messaggioBilancioMassa(input, output, scarti);
  const elemento = $("trace-work-error");
  if (!passoTreVisibile()) {
    if (!messaggio && elemento.dataset.bilancio === "1") {
      impostaMessaggio("trace-work-error");
      delete elemento.dataset.bilancio;
    }
    return messaggio;
  }
  if (messaggio) {
    impostaMessaggio("trace-work-error", messaggio);
    elemento.dataset.bilancio = "1";
    return messaggio;
  }
  if (elemento.dataset.bilancio === "1") {
    impostaMessaggio("trace-work-error");
    delete elemento.dataset.bilancio;
  }
  return "";
}

function testoQuantitaTotale(righe) {
  const totale = new Map();
  righe.forEach((riga) => {
    if (riga.quantitaNumero === null) return;
    totale.set(riga.unita, (totale.get(riga.unita) || 0) + riga.quantitaNumero);
  });
  return totale.size
    ? [...totale].map(([unita, quantita]) => formattaQuantita(quantita, unita)).join(" · ")
    : "0";
}

function creaRigaSintesi(nome, dettagli, quantita) {
  const item = document.createElement("div");
  item.className = "ingresso-line trace-summary-line";

  const description = document.createElement("div");
  description.className = "ingresso-line-description";
  const name = document.createElement("strong");
  name.textContent = nome;
  description.appendChild(name);
  const testoDettagli = dettagli.filter(Boolean).join(" · ");
  if (testoDettagli) {
    const details = document.createElement("span");
    details.textContent = testoDettagli;
    description.appendChild(details);
  }

  const weight = document.createElement("strong");
  weight.className = "ingresso-line-weight";
  weight.textContent = quantita;
  item.append(description, weight);
  return item;
}

function riempiSintesi(container, righe, messaggioVuoto) {
  container.replaceChildren();
  if (righe.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = messaggioVuoto;
    container.appendChild(empty);
    return;
  }
  righe.forEach((riga) => container.appendChild(creaRigaSintesi(riga.nome, riga.dettagli, riga.quantita)));
}

function testoOpzioneSelezionata(select) {
  return select.selectedIndex > 0 ? select.options[select.selectedIndex].textContent : "";
}

function aggiornaRiepilogoLavorazione() {
  const data = $("trace-work-date").value;
  $("trace-summary-date").textContent = data
    ? new Date(`${data}T00:00:00`).toLocaleDateString("it-IT")
    : "—";
  $("trace-summary-operator").textContent = $("trace-work-operator").value.trim() || "—";
  $("trace-summary-description").textContent = $("trace-work-description").value.trim() || "—";
  $("trace-summary-recipe").textContent = testoOpzioneSelezionata($("trace-work-recipe")) || "Lavorazione manuale";

  const input = righeCompilate("trace-work-inputs", ["lotto_id", "quantita"]).map((riga) => {
    const lotto = lottiDisponibili.find((item) => String(item.id) === riga.lotto_id);
    const quantita = riga.quantita === "" ? null : Number(riga.quantita);
    const quantitaValida = Number.isFinite(quantita);
    const dataTipo = lotto?.data_scadenza ? "Scadenza" : lotto?.data_tmc ? "TMC" : "";
    const dataValore = lotto?.data_scadenza || lotto?.data_tmc;
    return {
      nome: lotto?.articolo || "Lotto non selezionato",
      dettagli: [
        lotto?.codice_lotto,
        lotto?.categoria,
        dataTipo && dataValore && `${dataTipo}: ${formattaData(dataValore)}`,
      ],
      quantita: quantitaValida ? formattaQuantita(quantita, lotto?.unita_misura || "") : "—",
      quantitaNumero: quantitaValida ? quantita : null,
      unita: lotto?.unita_misura || "",
    };
  });
  const output = righeCompilate(
    "trace-work-outputs",
    ["articolo_id", "quantita", "tipo_data", "data", "origine"],
  ).map((riga) => {
    const articolo = articoli.find((item) => String(item.id) === riga.articolo_id);
    const quantita = riga.quantita === "" ? null : Number(riga.quantita);
    const quantitaValida = Number.isFinite(quantita);
    const tipoData = riga.tipo_data === "scadenza" ? "Scadenza" : riga.tipo_data === "tmc" ? "TMC" : "";
    return {
      nome: articolo?.nome || "Articolo non selezionato",
      dettagli: [
        articolo?.categoria?.trim(),
        tipoData && (riga.data ? `${tipoData}: ${formattaData(riga.data)}` : tipoData),
        riga.origine && `Origine: ${riga.origine}`,
      ],
      quantita: quantitaValida ? formattaQuantita(quantita, articolo?.unita_misura || "") : "—",
      quantitaNumero: quantitaValida ? quantita : null,
      unita: articolo?.unita_misura || "",
    };
  });

  $("trace-summary-input-count").textContent = String(input.length);
  $("trace-summary-output-count").textContent = String(output.length);
  $("trace-summary-input-qty").textContent = testoQuantitaTotale(input);
  $("trace-summary-output-qty").textContent = testoQuantitaTotale(output);
  $("trace-summary-input-badge").textContent = testoScelta(input.length, "lotto", "lotti");
  $("trace-summary-output-badge").textContent = testoScelta(output.length, "prodotto", "prodotti");
  riempiSintesi(
    $("trace-work-summary-inputs"),
    input,
    "Nessun lotto in input. Torna all'input per selezionarlo.",
  );
  riempiSintesi(
    $("trace-work-summary-outputs"),
    output,
    "Nessun prodotto in output. Torna all'output per aggiungerlo.",
  );
  aggiornaAvvisoBilancio();
}

function mostraPassoLavorazione(numero) {
  const sezione = document.querySelector('[data-trace-section="lavorazione"]');
  const passo = Number(numero);
  sezione.querySelectorAll("[data-trace-work-panel]").forEach((panel) => {
    const attivo = Number(panel.dataset.traceWorkPanel) === passo;
    panel.hidden = !attivo;
    panel.classList.toggle("active", attivo);
  });
  sezione.querySelectorAll("[data-trace-work-indicator]").forEach((indicator) => {
    const attivo = Number(indicator.dataset.traceWorkIndicator) === passo;
    indicator.classList.toggle("active", attivo);
    if (attivo) indicator.setAttribute("aria-current", "step");
    else indicator.removeAttribute("aria-current");
  });
  if (passo === 3) aggiornaRiepilogoLavorazione();
}

function quantitaDaCampo(value) {
  const testo = String(value ?? "").trim().replace(/\s/g, "").replace(",", ".");
  const numero = Number(testo);
  return Number.isFinite(numero) ? numero : NaN;
}

function applicaRicettaSelezionata() {
  const ricetta = ricette.find((item) => String(item.id) === $("trace-work-recipe").value);
  if (!ricetta) return;
  if (String(ricetta.unita_misura).toLocaleLowerCase("it") !== "kg") {
    impostaMessaggio(
      "trace-work-error",
      "La precompilazione ricetta richiede un articolo prodotto espresso in kg; puoi continuare inserendo manualmente i pesi.",
    );
    return;
  }
  const target = quantitaDaCampo($("trace-work-target-quantity").value);
  if (!Number.isFinite(target) || target <= 0) {
    impostaMessaggio("trace-work-error", "Inserisci una quantità prodotto prevista maggiore di zero.");
    $("trace-work-target-quantity").focus();
    return;
  }
  impostaMessaggio("trace-work-error");
  selezionaRicetta(ricetta, target);
  mostraPassoLavorazione(1);
}

function aggiungiRigaOutput() {
  creaRiga(
    "trace-work-outputs",
    [
      {
        name: "articolo_id",
        label: "Articolo prodotto",
        options: [{ value: "", label: "Seleziona articolo" }],
      },
      { name: "quantita", label: "Quantità" },
      {
        name: "tipo_data",
        label: "Tipo di data",
        required: false,
        options: [
          { value: "", label: "Nessuna data" },
          { value: "scadenza", label: "Scadenza" },
          { value: "tmc", label: "TMC" },
        ],
      },
      { name: "data", label: "Data", type: "date", required: false },
      { name: "origine", label: "Origine (non bovina)", type: "text", required: false },
    ],
    (select) => riempiSelectArticoliOutput(select),
    "Rimuovi prodotto output",
  );
  aggiornaAiutoOutput();
}

function aggiungiRigaScarto() {
  creaRiga(
    "trace-work-scraps",
    [
      { name: "descrizione", label: "Descrizione", type: "text" },
      { name: "quantita", label: "Quantità" },
      {
        name: "unita_misura",
        label: "Unità",
        options: [{ value: "kg", label: "kg" }, { value: "pz", label: "pz" }],
      },
    ],
    null,
    "Rimuovi scarto",
  );
  const descrizione = $("trace-work-scraps").lastElementChild.querySelector('[data-field="descrizione"]');
  descrizione.maxLength = 120;
  descrizione.minLength = 1;
}

function leggiRighe(containerId, fields) {
  return [...$(containerId).querySelectorAll(".trace-line")].map((row) => {
    const result = {};
    fields.forEach((field) => {
      const value = row.querySelector(`[data-field="${field}"]`).value.trim();
      result[field] = field === "descrizione" || field === "unita_misura"
        ? value
        : field === "articolo_id" || field === "lotto_id" ? Number(value) : value;
    });
    return result;
  });
}

function renderLotti() {
  const query = $("trace-search").value.trim().toLocaleLowerCase("it");
  const visibili = lotti.filter((lotto) => [
    lotto.codice_lotto,
    lotto.articolo,
    lotto.tipo_lotto,
  ].some((value) => String(value ?? "").toLocaleLowerCase("it").includes(query)));
  const tbody = $("trace-lots-tbody");
  tbody.innerHTML = visibili.length
    ? visibili.map((lotto) => `
      <tr>
        <td><strong>${esc(lotto.codice_lotto)}</strong></td>
        <td>${esc(lotto.articolo)}</td>
        <td><span class="trace-type trace-type-${esc(lotto.tipo_lotto)}">${lotto.tipo_lotto === "A" ? "Acquisto" : "Produzione"}</span></td>
        <td>${esc(formattaData(lotto.data_creazione))}</td>
        <td>${esc(formattaQuantita(lotto.quantita_disponibile, lotto.unita_misura))}</td>
        <td><button class="btn ghost trace-detail-button" type="button" data-lotto-id="${Number(lotto.id)}">Traccia</button></td>
      </tr>`).join("")
    : '<tr><td colspan="6" class="empty">Nessun lotto corrisponde ai filtri.</td></tr>';

  tbody.querySelectorAll("[data-lotto-id]").forEach((button) => {
    button.addEventListener("click", () => mostraDettaglioLotto(button.dataset.lottoId));
  });
}

function appendTesto(parent, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  parent.appendChild(element);
  return element;
}

function creaFatti(entries) {
  const facts = document.createElement("div");
  facts.className = "trace-facts";
  entries.forEach(([label, value]) => {
    const fact = document.createElement("div");
    appendTesto(fact, "span", "", label);
    appendTesto(fact, "strong", "", value);
    facts.appendChild(fact);
  });
  return facts;
}

const TIPI_MOVIMENTO = {
  INGRESSO: "Ingresso",
  CONSUMO: "Consumo in lavorazione",
  PRODUZIONE: "Produzione",
  RETTIFICA: "Rettifica",
  VENDITA: "Vendita",
};

const MOTIVI_MOVIMENTO = {
  inventario: "Inventario",
  calo: "Calo",
  reso: "Reso",
  errore: "Errore",
};

function tipoLottoDaCodice(codice) {
  const match = String(codice ?? "").match(/([AV])$/i);
  return match ? match[1].toUpperCase() : null;
}

function creaListaStoria(rows, creaRiga, messaggioVuoto) {
  if (!rows.length) {
    const vuoto = document.createElement("div");
    appendTesto(vuoto, "p", "trace-history-empty", messaggioVuoto);
    return vuoto;
  }
  const list = document.createElement("ul");
  list.className = "trace-history-list";
  rows.forEach((row) => list.appendChild(creaRiga(row)));
  return list;
}

function appendSottoSezione(parent, titolo, list) {
  appendTesto(parent, "p", "trace-detail-eyebrow", titolo);
  parent.appendChild(list);
}

function creaRigaLotto(row, unita = "") {
  const item = document.createElement("li");
  item.className = "trace-history-row";

  const codice = row.codice_lotto || "—";
  const tipo = tipoLottoDaCodice(codice);
  if (tipo) {
    const badge = document.createElement("span");
    badge.className = `trace-type trace-type-${tipo}`;
    badge.textContent = codice;
    item.appendChild(badge);
  } else {
    appendTesto(item, "span", "trace-history-code", codice);
  }

  appendTesto(item, "span", "trace-history-label", row.articolo || "—");

  const qty = document.createElement("span");
  qty.className = "trace-history-qty";
  qty.textContent = formattaQuantita(row.quantita, unita || row.unita_misura);
  item.appendChild(qty);

  if (row.lotto_id != null) {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "btn ghost trace-lot-link";
    open.textContent = "Apri lotto";
    open.addEventListener("click", () => mostraDettaglioLotto(row.lotto_id, true));
    item.appendChild(open);
  }
  return item;
}

function creaRigaScarto(row) {
  const item = document.createElement("li");
  item.className = "trace-history-row trace-history-row--wide";
  appendTesto(item, "span", "trace-history-label", row.descrizione || "—");
  appendTesto(
    item,
    "span",
    "trace-history-qty",
    formattaQuantita(row.quantita, row.unita_misura),
  );
  return item;
}

function creaRigaVendita(vendita) {
  const item = document.createElement("li");
  item.className = "trace-history-row trace-history-row-movement";
  const tipoDocumento = vendita.tipo_documento === "DDT" ? "DDT" : "Ricevuta";
  appendTesto(item, "span", "trace-history-date", formattaData(vendita.data));
  appendTesto(
    item,
    "span",
    "trace-history-label",
    `${tipoDocumento} n. ${vendita.numero} · ${vendita.cliente || "Banco"}`,
  );
  appendTesto(
    item,
    "span",
    "trace-history-qty",
    formattaQuantita(vendita.quantita, vendita.unita_misura),
  );
  return item;
}

function creaRigaMovimento(movimento, unita) {
  const item = document.createElement("li");
  item.className = "trace-history-row trace-history-row-movement";
  appendTesto(item, "span", "trace-history-date", formattaData(movimento.creato_il));

  let etichetta = TIPI_MOVIMENTO[movimento.tipo] || movimento.tipo;
  if (movimento.motivo) {
    const motivo = MOTIVI_MOVIMENTO[movimento.motivo] || movimento.motivo;
    etichetta = `${etichetta} · ${motivo}`;
  }
  appendTesto(item, "span", "trace-history-label", etichetta);

  const delta = Number(movimento.quantita_delta);
  const qty = document.createElement("span");
  qty.className = "trace-history-qty";
  if (Number.isFinite(delta)) {
    qty.classList.add(delta > 0 ? "trace-history-qty-positive" : "trace-history-qty-negative");
    const segno = delta > 0 ? "+" : "";
    qty.textContent = `${segno}${formattaQuantita(movimento.quantita_delta, unita)}`;
  } else {
    qty.textContent = formattaQuantita(movimento.quantita_delta, unita);
  }
  item.appendChild(qty);
  return item;
}

function appendMetaLavorazione(parent, lavorazione) {
  const meta = document.createElement("div");
  meta.className = "trace-history-meta";
  const parti = [
    lavorazione.descrizione && { testo: lavorazione.descrizione, ruolo: "descrizione" },
    lavorazione.operatore && { testo: lavorazione.operatore, ruolo: "operatore" },
  ].filter(Boolean);
  if (!parti.length) {
    appendTesto(meta, "span", "trace-history-empty", "Nessuna descrizione");
  } else {
    parti.forEach(({ testo, ruolo }) => {
      appendTesto(meta, "span", `trace-history-chip trace-history-chip-${ruolo}`, testo);
    });
  }
  parent.appendChild(meta);
}

function appendBloccoLavorazione(parent, lavorazione, titoloEvento) {
  const evento = document.createElement("div");
  evento.className = "trace-history-event";
  appendTesto(
    evento,
    "h5",
    "trace-history-event-title",
    `${titoloEvento} · ${formattaData(lavorazione.data)}`,
  );
  appendMetaLavorazione(evento, lavorazione);
  appendSottoSezione(
    evento,
    "Lotti input consumati",
    creaListaStoria(
      lavorazione.input,
      (row) => creaRigaLotto(row),
      "Nessun lotto input registrato.",
    ),
  );
  appendSottoSezione(
    evento,
    "Output prodotti",
    creaListaStoria(
      lavorazione.output,
      (row) => creaRigaLotto(row),
      "Nessun output registrato.",
    ),
  );
  appendSottoSezione(
    evento,
    "Scarti",
    creaListaStoria(lavorazione.scarti, creaRigaScarto, "Nessuno scarto registrato."),
  );
  parent.appendChild(evento);
}

function creaFormRettifica(dettaglio) {
  if (document.body.dataset.role !== "admin") return null;

  const form = document.createElement("form");
  form.className = "form-card trace-detail-block trace-rettifica-form";

  const row = document.createElement("div");
  row.className = "row trace-rettifica-row";

  const heading = document.createElement("div");
  heading.className = "trace-rettifica-head";
  appendTesto(heading, "h4", "", "Rettifica giacenza");
  appendTesto(
    heading,
    "p",
    "trace-help",
    "Delta ±; la giacenza non può diventare negativa.",
  );
  row.appendChild(heading);

  const deltaLabel = document.createElement("label");
  deltaLabel.textContent = `Delta (${dettaglio.unita_misura})`;
  const deltaInput = document.createElement("input");
  deltaInput.type = "number";
  deltaInput.step = "0.001";
  deltaInput.required = true;
  deltaInput.inputMode = "decimal";
  deltaInput.placeholder = "-0.250";
  deltaLabel.appendChild(deltaInput);
  row.appendChild(deltaLabel);

  const motivoLabel = document.createElement("label");
  motivoLabel.textContent = "Motivo";
  const motivoSelect = document.createElement("select");
  motivoSelect.required = true;
  [
    ["inventario", "Inventario"],
    ["calo", "Calo"],
    ["reso", "Reso"],
    ["errore", "Errore"],
  ].forEach(([value, label]) => motivoSelect.appendChild(creaOpzione(value, label)));
  motivoLabel.appendChild(motivoSelect);
  row.appendChild(motivoLabel);

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "btn primary";
  submit.textContent = "Registra rettifica";
  row.appendChild(submit);
  form.appendChild(row);

  const feedback = appendTesto(form, "p", "trace-help trace-rettifica-feedback", "");
  feedback.setAttribute("role", "status");
  feedback.setAttribute("aria-live", "polite");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    feedback.textContent = "";
    if (!deltaInput.value || Number(deltaInput.value) === 0) {
      feedback.textContent = "Inserisci un delta diverso da zero.";
      return;
    }

    submit.disabled = true;
    try {
      await api(
        `/api/v1/tracciabilita/lotti/${encodeURIComponent(dettaglio.id)}/rettifiche`,
        {
          method: "POST",
          body: JSON.stringify({
            delta: deltaInput.value,
            motivo: motivoSelect.value,
          }),
        },
      );
      await loadTracciabilita();
      await mostraDettaglioLotto(dettaglio.id);
    } catch (error) {
      feedback.textContent = `Impossibile registrare la rettifica: ${error.message}`;
    } finally {
      submit.disabled = false;
    }
  });
  return form;
}

function renderDettaglio(dettaglio) {
  dettaglioCorrente = dettaglio;
  const container = $("trace-detail");
  container.replaceChildren();
  container.hidden = false;

  const header = document.createElement("div");
  header.className = "trace-detail-head";
  const heading = document.createElement("div");
  appendTesto(heading, "p", "eyebrow", "Genealogia del lotto");
  appendTesto(heading, "h3", "", dettaglio.codice_lotto);
  appendTesto(heading, "p", "trace-help", `${dettaglio.articolo} · ${formattaData(dettaglio.data_creazione)}`);
  header.appendChild(heading);
  const actions = document.createElement("div");
  actions.className = "row";
  const download = document.createElement("button");
  download.type = "button";
  download.className = "btn primary";
  download.textContent = "Scarica scheda PDF";
  download.addEventListener("click", () => scaricaSchedaLotto(dettaglio.id, download));
  actions.appendChild(download);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "btn ghost";
  close.textContent = cronologiaDettaglio.length ? "Indietro" : "Chiudi";
  close.addEventListener("click", () => {
    if (cronologiaDettaglio.length) {
      renderDettaglio(cronologiaDettaglio.pop());
    } else {
      container.hidden = true;
    }
  });
  actions.appendChild(close);
  header.appendChild(actions);
  container.appendChild(header);

  container.appendChild(creaFatti([
    ["Tipo", dettaglio.tipo_lotto === "A" ? "Ingresso" : "Produzione"],
    ["Quantità iniziale", formattaQuantita(dettaglio.quantita_iniziale, dettaglio.unita_misura)],
    ["Disponibile", formattaQuantita(dettaglio.quantita_disponibile, dettaglio.unita_misura)],
  ]));
  const formRettifica = creaFormRettifica(dettaglio);
  if (formRettifica) container.appendChild(formRettifica);

  const metadata = document.createElement("div");
  metadata.className = "trace-detail-block";
  appendTesto(metadata, "h4", "", "Metadati del lotto");
  const fattiLotto = [
    ["Lotto fornitore", dettaglio.lotto_fornitore || "—"],
    ["Origine", dettaglio.origine || "—"],
  ];
  if (dettaglio.denominazione_vendita) {
    fattiLotto.push(
      ["Denominazione di vendita", dettaglio.nome_vendita || dettaglio.denominazione_vendita],
      ["Categoria di carcassa", dettaglio.categoria_bovina || "—"],
    );
    if (dettaglio.indicazione_eta) {
      fattiLotto.push(["Età alla macellazione", dettaglio.indicazione_eta]);
    }
    fattiLotto.push(
      ["Codice di riferimento", dettaglio.codice_riferimento || "—"],
      ["Bollo del macello", dettaglio.bollo_macello || "—"],
      ["Paese di sezionamento", dettaglio.paese_sezionamento || "—"],
      ["Laboratorio di sezionamento", dettaglio.bollo_sezionamento || "—"],
      ["Data di macellazione", formattaData(dettaglio.data_macellazione)],
    );
  }
  fattiLotto.push(
    ["Scadenza", formattaData(dettaglio.data_scadenza)],
    ["TMC", formattaData(dettaglio.data_tmc)],
    [
      "Temperatura all'ingresso",
      dettaglio.temperatura_ingresso != null
        ? formattaQuantita(dettaglio.temperatura_ingresso, "°C")
        : "—",
    ],
  );
  metadata.appendChild(creaFatti(fattiLotto));
  container.appendChild(metadata);

  if (dettaglio.documento_ingresso) {
    const ingresso = dettaglio.documento_ingresso;
    const documentBlock = document.createElement("div");
    documentBlock.className = "trace-detail-block";
    appendTesto(documentBlock, "h4", "", "Documento di ingresso");
    documentBlock.appendChild(creaFatti([
      ["Data ingresso", formattaData(ingresso.data)],
      ["DDT", ingresso.numero_ddt || "—"],
      ["Fornitore", ingresso.fornitore || "—"],
    ]));
    container.appendChild(documentBlock);
  }

  if (dettaglio.note_lotto) {
    const notes = document.createElement("div");
    notes.className = "trace-detail-block";
    appendTesto(notes, "h4", "", "Note del lotto");
    appendTesto(notes, "p", "", dettaglio.note_lotto);
    container.appendChild(notes);
  }

  const storia = document.createElement("div");
  storia.className = "trace-history";
  appendTesto(storia, "h4", "trace-history-title", "Storia del lotto");
  const storiaBody = document.createElement("div");
  storiaBody.className = "trace-history-body";

  const lavorazione = dettaglio.lavorazione;
  if (lavorazione) {
    appendBloccoLavorazione(storiaBody, lavorazione, "Lavorazione di nascita");
  }

  appendTesto(storiaBody, "p", "trace-detail-eyebrow", "Genealogia in avanti");
  if (dettaglio.lavorazioni_successive.length) {
    dettaglio.lavorazioni_successive.forEach((successiva) => {
      const evento = document.createElement("div");
      evento.className = "trace-history-event";
      appendTesto(
        evento,
        "h5",
        "trace-history-event-title",
        `Lavorazione · ${formattaData(successiva.data)}`,
      );
      appendMetaLavorazione(evento, successiva);
      appendSottoSezione(
        evento,
        "Lotti prodotti",
        creaListaStoria(
          successiva.output,
          (row) => creaRigaLotto(row),
          "Nessun lotto prodotto registrato.",
        ),
      );
      storiaBody.appendChild(evento);
    });
  } else {
    appendTesto(storiaBody, "p", "trace-history-empty", "Nessuna lavorazione successiva registrata.");
  }

  appendSottoSezione(
    storiaBody,
    "Vendite collegate",
    creaListaStoria(
      dettaglio.vendite,
      creaRigaVendita,
      "Nessuna vendita registrata.",
    ),
  );

  appendSottoSezione(
    storiaBody,
    "Movimenti di giacenza",
    creaListaStoria(
      dettaglio.movimenti,
      (movimento) => creaRigaMovimento(movimento, dettaglio.unita_misura),
      "Nessun movimento registrato.",
    ),
  );

  storia.appendChild(storiaBody);
  container.appendChild(storia);
  container.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function scaricaSchedaLotto(lottoId, button) {
  impostaMessaggio("trace-lots-error");
  button.disabled = true;
  try {
    const blob = await apiGetBlob(
      `/api/v1/tracciabilita/lotti/${encodeURIComponent(lottoId)}/scheda.pdf`,
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `scheda_lotto_${lottoId}.pdf`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    impostaMessaggio("trace-lots-error", `Impossibile scaricare la scheda PDF: ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function mostraDettaglioLotto(lottoId, daInput = false) {
  impostaMessaggio("trace-lots-error");
  try {
    const dettaglio = await api(`/api/v1/tracciabilita/lotti/${encodeURIComponent(lottoId)}`);
    if (daInput) {
      if (dettaglioCorrente) cronologiaDettaglio.push(dettaglioCorrente);
    } else {
      cronologiaDettaglio = [];
    }
    renderDettaglio(dettaglio);
  } catch (error) {
    impostaMessaggio("trace-lots-error", `Impossibile caricare il dettaglio: ${error.message}`);
  }
}

export async function loadTracciabilita() {
  impostaMessaggio("trace-work-data-error");
  impostaMessaggio("trace-lots-error");
  impostaMessaggio("trace-recipes-error");
  const soloDisponibili = $("trace-only-available").checked;
  const filtri = new URLSearchParams();
  if (soloDisponibili) filtri.set("solo_disponibili", "true");
  const dataDal = $("trace-date-from").value;
  const dataAl = $("trace-date-to").value;
  if (dataDal) filtri.set("data_dal", dataDal);
  if (dataAl) filtri.set("data_al", dataAl);
  const query = filtri.toString();
  const risultati = await Promise.allSettled([
    api("/api/v1/articoli"),
    api(`/api/v1/tracciabilita/lotti${query ? `?${query}` : ""}`),
    api("/api/v1/tracciabilita/lotti?solo_disponibili=true"),
    api("/api/v1/dipendenti"),
    api("/api/v1/ricette"),
  ]);

  const erroriDati = [];
  if (risultati[0].status === "fulfilled") {
    articoli = risultati[0].value;
  } else {
    articoli = [];
    erroriDati.push(`articoli: ${risultati[0].reason?.message || risultati[0].reason}`);
  }
  if (risultati[1].status === "fulfilled") {
    lotti = risultati[1].value;
    renderLotti();
  } else {
    lotti = [];
    impostaMessaggio("trace-lots-error", `Impossibile caricare i lotti: ${risultati[1].reason?.message || risultati[1].reason}`);
    $("trace-lots-tbody").innerHTML = '<tr><td colspan="6" class="empty">Errore nel caricamento dei lotti.</td></tr>';
  }
  if (risultati[2].status === "fulfilled") {
    lottiDisponibili = risultati[2].value;
  } else {
    lottiDisponibili = [];
    erroriDati.push(`lotti disponibili: ${risultati[2].reason?.message || risultati[2].reason}`);
  }
  if (risultati[3].status === "fulfilled") {
    dipendenti = risultati[3].value;
  } else {
    dipendenti = [];
    erroriDati.push(`dipendenti: ${risultati[3].reason?.message || risultati[3].reason}`);
  }
  if (risultati[4].status === "fulfilled") {
    ricette = risultati[4].value;
  } else {
    ricette = [];
    erroriDati.push(`ricette: ${risultati[4].reason?.message || risultati[4].reason}`);
    impostaMessaggio(
      "trace-recipes-error",
      `Impossibile caricare le ricette: ${risultati[4].reason?.message || risultati[4].reason}`,
    );
  }
  riempiSelectArticoli($("trace-recipe-product"));
  renderRicette();
  lottiCaricati = risultati[1].status === "fulfilled"
    && risultati[2].status === "fulfilled"
    && risultati[4].status === "fulfilled";
  impostaMessaggio(
    "trace-work-data-error",
    erroriDati.length ? `Impossibile caricare i dati per le lavorazioni (${erroriDati.join("; ")}).` : "",
  );
  aggiornaSelettoriRighe();
}

function attivaTab(nome) {
  document.querySelectorAll("[data-trace-tab]").forEach((button) => {
    const active = button.dataset.traceTab === nome;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("[data-trace-section]").forEach((section) => {
    const active = section.dataset.traceSection === nome;
    section.hidden = !active;
    section.classList.toggle("active", active);
  });
  if (["lavorazione", "ricette"].includes(nome) && !lottiCaricati) loadTracciabilita();
}

function configuraFormLavorazione() {
  $("trace-work-date").value = dataLocaleISO();
  aggiornaLanciData();
  aggiornaOperatoreLogin();
  aggiungiRigaInput();
  aggiungiRigaOutput();
  document.querySelector('[data-trace-section="lavorazione"]').addEventListener("click", (event) => {
    const button = event.target.closest("[data-trace-work-step]");
    if (!button) return;
    mostraPassoLavorazione(button.dataset.traceWorkStep);
  });
  $("btn-trace-add-input").addEventListener("click", aggiungiRigaInput);
  $("btn-trace-add-output").addEventListener("click", aggiungiRigaOutput);
  $("btn-trace-add-scrap").addEventListener("click", aggiungiRigaScarto);
  ["btn-trace-add-input", "btn-trace-add-output"].forEach((id) => {
    $(id).addEventListener("click", () => {
      $("trace-work-confirm-weights").checked = false;
    });
  });
  $("btn-trace-apply-recipe").addEventListener("click", applicaRicettaSelezionata);
  $("trace-work-recipe-apri").addEventListener("click", () => {
    scegliRicettaBanco();
  });
  aggiornaControlliRicetta();
  ["trace-work-date", "trace-work-description"].forEach((id) => {
    $(id).addEventListener("input", aggiornaRiepilogoLavorazione);
    $(id).addEventListener("change", aggiornaRiepilogoLavorazione);
  });
  $("trace-work-recipe").addEventListener("change", () => {
    const ricetta = ricette.find((item) => String(item.id) === $("trace-work-recipe").value);
    const help = $("trace-work-recipe-help");
    impostaMessaggio("trace-work-error");
    aggiornaControlliRicetta();
    if (!ricetta) {
      $("trace-work-target-quantity").value = "";
      $("trace-work-confirm-weights").checked = false;
      help.hidden = true;
      return;
    }
    $("trace-work-target-quantity").value = Number(ricetta.resa_attesa).toFixed(3);
    applicaRicettaSelezionata();
  });
  $("trace-work-target-quantity").addEventListener("change", () => {
    if (!$("trace-work-recipe").value) return;
    applicaRicettaSelezionata();
  });
  ["trace-work-inputs", "trace-work-outputs"].forEach((containerId) => {
    $(containerId).addEventListener("click", (event) => {
      const tipoData = event.target.closest("[data-tipo-data]");
      if (tipoData && containerId === "trace-work-outputs") {
        const row = tipoData.closest(".trace-line");
        const select = row?.querySelector('[data-field="tipo_data"]');
        if (select) {
          select.value = tipoData.dataset.tipoData;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          aggiornaPulsantiTipoData(row);
        }
        return;
      }
      if (event.target.closest(".btn.danger")) {
        $("trace-work-confirm-weights").checked = false;
        if (containerId === "trace-work-inputs") aggiornaOutputPerCategoriaInput();
      }
    });
    $(containerId).addEventListener("input", () => {
      $("trace-work-confirm-weights").checked = false;
      aggiornaAvvisoBilancio();
    });
    $(containerId).addEventListener("change", (event) => {
      $("trace-work-confirm-weights").checked = false;
      if (containerId === "trace-work-inputs" && event.target.matches('[data-field="lotto_id"]')) {
        aggiornaOutputPerCategoriaInput();
      }
    });
  });
  ["input", "change", "click"].forEach((tipo) => {
    $("trace-work-scraps").addEventListener(tipo, aggiornaAvvisoBilancio);
  });
  $("trace-work-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    impostaMessaggio("trace-work-error");
    if (!$("trace-work-confirm-weights").checked) {
      mostraPassoLavorazione(3);
      impostaMessaggio("trace-work-error", "Conferma i pesi rilevati prima di registrare la lavorazione.");
      return;
    }
    let input = leggiRighe("trace-work-inputs", ["lotto_id", "quantita"]);
    const outputRighe = leggiRighe(
      "trace-work-outputs",
      ["articolo_id", "quantita", "tipo_data", "data", "origine"],
    );
    const ricetta = ricette.find((item) => String(item.id) === $("trace-work-recipe").value);
    if (ricetta) {
      const ingredientiPresenti = new Set(
        input
          .map((riga) => lottiDisponibili.find((lotto) => String(lotto.id) === String(riga.lotto_id))?.articolo_id)
          .filter((articoloId) => articoloId !== undefined)
          .map(String),
      );
      const ingredientiMancanti = ricetta.ingredienti
        .filter((ingrediente) => ingrediente.obbligatorio && !ingredientiPresenti.has(String(ingrediente.articolo_id)))
        .map((ingrediente) => ingrediente.articolo_nome);
      if (ingredientiMancanti.length) {
        impostaMessaggio(
          "trace-work-error",
          `La ricetta richiede questi ingredienti: ${ingredientiMancanti.join(", ")}.`,
        );
        return;
      }
      if (!outputRighe.some((riga) => String(riga.articolo_id) === String(ricetta.articolo_id))) {
        impostaMessaggio(
          "trace-work-error",
          `Aggiungi il prodotto previsto dalla ricetta: ${ricetta.articolo_nome}.`,
        );
        return;
      }
    }
    if (outputRighe.some((riga) => riga.tipo_data && !riga.data)) {
      impostaMessaggio("trace-work-error", "Inserisci la data del tipo selezionato per ogni prodotto.");
      return;
    }
    const output = outputRighe.map(({ tipo_data, data, origine, ...riga }) => ({
      ...riga,
      origine: origine || null,
      data_scadenza: tipo_data === "scadenza" ? data : null,
      data_tmc: tipo_data === "tmc" ? data : null,
    }));
    const scarti = leggiRighe("trace-work-scraps", ["descrizione", "quantita", "unita_misura"]);
    if (!input.length || !output.length) {
      impostaMessaggio("trace-work-error", "La lavorazione richiede almeno un lotto in ingresso e un prodotto in uscita.");
      return;
    }
    aggiornaOperatoreLogin();
    const operatoreId = Number($("trace-work-operator").dataset.operatoreId);
    if (!Number.isInteger(operatoreId) || operatoreId <= 0) {
      mostraPassoLavorazione(1);
      impostaMessaggio("trace-work-error", "Operatore non identificato. Accedi di nuovo.");
      return;
    }
    const { input: consumi, output: prodotti, scarti: rifili } = datiBilancioLavorazione();
    const bilancio = messaggioBilancioMassa(consumi, prodotti, rifili);
    if (bilancio) {
      mostraPassoLavorazione(3);
      impostaMessaggio("trace-work-error", bilancio);
      $("trace-work-error").dataset.bilancio = "1";
      return;
    }
    const oggi = dataLocaleISO();
    const lottiTmcSuperato = new Set(
      input
        .filter((riga) => {
          const lotto = lottiDisponibili.find((item) => String(item.id) === String(riga.lotto_id));
          return lotto?.data_tmc && String(lotto.data_tmc).slice(0, 10) < oggi;
        })
        .map((riga) => String(riga.lotto_id)),
    );
    if (lottiTmcSuperato.size && !window.confirm(
      "Uno o più lotti hanno il TMC superato. Confermi esplicitamente il loro utilizzo?",
    )) return;
    input = input.map((riga) => ({
      ...riga,
      conferma_tmc_scaduto: lottiTmcSuperato.has(String(riga.lotto_id)),
    }));
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const result = await api("/api/v1/tracciabilita/lavorazioni", {
        method: "POST",
        body: JSON.stringify({
          data: $("trace-work-date").value,
          descrizione: $("trace-work-description").value.trim(),
          operatore_id: operatoreId,
          ricetta_id: ricetta?.id ?? null,
          input,
          output,
          scarti,
        }),
      });
      const codici = result.lotti.map((lotto) => lotto.codice_lotto).join(", ");
      impostaMessaggio("trace-work-error", `Lavorazione registrata. Lotti prodotti: ${codici}`, true);
      form.reset();
      $("trace-work-date").value = dataLocaleISO();
      aggiornaLanciData();
      aggiornaOperatoreLogin();
      $("trace-work-inputs").replaceChildren();
      $("trace-work-outputs").replaceChildren();
      $("trace-work-scraps").replaceChildren();
      $("trace-work-recipe-help").hidden = true;
      aggiornaControlliRicetta();
      mostraPassoLavorazione(1);
      await loadTracciabilita();
      aggiungiRigaInput();
      aggiungiRigaOutput();
    } catch (error) {
      impostaMessaggio("trace-work-error", `Impossibile registrare la lavorazione: ${error.message}`);
    } finally {
      button.disabled = false;
    }
  });
}

export function initTracciabilita() {
  collegaTastieraQuantita($("trace-work-target-quantity"), { unita: "kg" });
  collegaTastieraTesto($("trace-search"), {
    titolo: "Filtra lotti",
    segnaposto: "Codice, lotto, articolo",
    chiaveRecenti: "gestlab-filtro-lotti-recenti",
    applicaSubito: true,
    soloBanco: true,
    spazio: true,
  });
  collegaTastieraTesto($("trace-work-description"), {
    titolo: "Descrizione lavorazione",
    segnaposto: "Descrizione",
    chiaveRecenti: "gestlab-descrizioni-lavorazione-recenti",
    spazio: true,
  });
  collegaModaleData($("trace-date-from"), {
    titolo: "Data dal",
    profilo: "passato",
    obbligatoria: false,
    segnaposto: "Qualsiasi data",
  });
  collegaModaleData($("trace-date-to"), {
    titolo: "Data al",
    profilo: "passato",
    obbligatoria: false,
    segnaposto: "Qualsiasi data",
  });
  collegaModaleData($("trace-work-date"), {
    titolo: "Data lavorazione",
    profilo: "passato",
    obbligatoria: true,
  });
  collegaTastieraQuantita($("trace-recipe-yield"), { unita: unitaProdottoRicetta });
  collegaTastieraQuantita($("trace-recipe-scrap"), { unita: unitaProdottoRicetta });
  document.querySelectorAll("[data-trace-tab]").forEach((button) => {
    button.addEventListener("click", () => attivaTab(button.dataset.traceTab));
  });
  $("trace-search").addEventListener("input", renderLotti);
  $("trace-only-available").addEventListener("change", loadTracciabilita);
  $("trace-date-from").addEventListener("change", loadTracciabilita);
  $("trace-date-to").addEventListener("change", loadTracciabilita);
  $("btn-trace-refresh").addEventListener("click", loadTracciabilita);
  configuraFormLavorazione();
  configuraFormRicette();
}
