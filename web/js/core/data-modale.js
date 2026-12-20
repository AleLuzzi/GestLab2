/** Modale data per il banco: stepper giorno/mese/anno, niente calendario nativo. */

const MESI_BREVI = ["GEN", "FEB", "MAR", "APR", "MAG", "GIU", "LUG", "AGO", "SET", "OTT", "NOV", "DIC"];
const SCORCIATOIE_PASSATO = [
  { etichetta: "Oggi", giorni: 0 },
  { etichetta: "Ieri", giorni: -1 },
  { etichetta: "−2 giorni", giorni: -2 },
  { etichetta: "−3 giorni", giorni: -3 },
];
const SCORCIATOIE_FUTURO = [
  { etichetta: "+7 giorni", giorni: 7 },
  { etichetta: "+14 giorni", giorni: 14 },
  { etichetta: "+30 giorni", giorni: 30 },
  { etichetta: "+60 giorni", giorni: 60 },
  { etichetta: "+90 giorni", giorni: 90 },
];

const campiCollegati = new Map();

let dialog = null;
let sessione = null;

function dueCifre(valore) {
  return String(valore).padStart(2, "0");
}

function oggiLocale() {
  const oggi = new Date();
  return {
    anno: oggi.getFullYear(),
    mese: oggi.getMonth() + 1,
    giorno: oggi.getDate(),
  };
}

export function giorniNelMese(anno, mese) {
  return new Date(Number(anno), Number(mese), 0).getDate();
}

export function adattaGiorno(anno, mese, giorno) {
  const massimo = giorniNelMese(anno, mese);
  const giornoNumero = Math.max(1, Number(giorno) || 1);
  return Math.min(giornoNumero, massimo);
}

export function dataISO(anno, mese, giorno) {
  const giornoAdatto = adattaGiorno(anno, mese, giorno);
  return `${anno}-${dueCifre(mese)}-${dueCifre(giornoAdatto)}`;
}

export function partiDaISO(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!match) return null;
  const anno = Number(match[1]);
  const mese = Number(match[2]);
  const giorno = Number(match[3]);
  if (mese < 1 || mese > 12) return null;
  if (giorno < 1 || giorno > giorniNelMese(anno, mese)) return null;
  return { anno, mese, giorno };
}

export function isoConOffset(giorni, daISO) {
  const base = partiDaISO(daISO) || oggiLocale();
  const data = new Date(base.anno, base.mese - 1, base.giorno + Number(giorni || 0));
  return dataISO(data.getFullYear(), data.getMonth() + 1, data.getDate());
}

export function formattaDataBreve(iso) {
  const parti = partiDaISO(iso);
  if (!parti) return "";
  return `${dueCifre(parti.giorno)}/${dueCifre(parti.mese)}/${parti.anno}`;
}

export function formattaDataItaliana(iso) {
  const parti = partiDaISO(iso);
  if (!parti) return "";
  const data = new Date(parti.anno, parti.mese - 1, parti.giorno);
  return data.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function limitiAnno(riferimento = oggiLocale().anno) {
  const anno = Number(riferimento) || oggiLocale().anno;
  return { minimo: anno - 10, massimo: anno + 5 };
}

export function avanzaParte(parti, campo, delta, opzioni = {}) {
  const corrente = {
    anno: Number(parti.anno),
    mese: Number(parti.mese),
    giorno: Number(parti.giorno),
  };
  const passo = Number(delta) || 0;
  let successivo = { ...corrente };

  if (campo === "giorno") {
    const data = new Date(corrente.anno, corrente.mese - 1, corrente.giorno + passo);
    successivo = {
      anno: data.getFullYear(),
      mese: data.getMonth() + 1,
      giorno: data.getDate(),
    };
  } else if (campo === "mese") {
    let mese = corrente.mese + passo;
    let anno = corrente.anno;
    while (mese > 12) {
      mese -= 12;
      anno += 1;
    }
    while (mese < 1) {
      mese += 12;
      anno -= 1;
    }
    successivo = {
      anno,
      mese,
      giorno: adattaGiorno(anno, mese, corrente.giorno),
    };
  } else if (campo === "anno") {
    const anno = corrente.anno + passo;
    successivo = {
      anno,
      mese: corrente.mese,
      giorno: adattaGiorno(anno, corrente.mese, corrente.giorno),
    };
  }

  return vincolaParti(successivo, opzioni);
}

export function vincolaParti(parti, opzioni = {}) {
  const limiti = limitiAnno();
  let anno = Math.min(limiti.massimo, Math.max(limiti.minimo, Number(parti.anno)));
  let mese = Math.min(12, Math.max(1, Number(parti.mese) || 1));
  let giorno = adattaGiorno(anno, mese, parti.giorno);
  let iso = dataISO(anno, mese, giorno);
  const massimo = typeof opzioni.massimo === "function" ? opzioni.massimo() : opzioni.massimo;
  if (massimo && iso > massimo) {
    const tetto = partiDaISO(massimo);
    if (tetto) return tetto;
  }
  return { anno, mese, giorno };
}

function modalitaBanco() {
  return document.body.dataset.modalita === "banco";
}

function pulsanteLancio(input) {
  return input?.id ? document.getElementById(`${input.id}-apri`) : null;
}

function testoLancio(input, opzioni) {
  const breve = formattaDataBreve(input?.value);
  if (breve) return breve;
  return opzioni?.segnaposto || "Seleziona data";
}

export function aggiornaLancioData(input) {
  if (!input) return;
  const opzioni = campiCollegati.get(input) || {};
  const lancio = pulsanteLancio(input);
  if (!lancio) return;
  const vuoto = !partiDaISO(input.value);
  lancio.textContent = testoLancio(input, opzioni);
  lancio.dataset.vuoto = String(vuoto);
  lancio.disabled = Boolean(input.disabled);
}

export function aggiornaLanciData() {
  campiCollegati.forEach((_opzioni, input) => aggiornaLancioData(input));
}

function massimoSessione() {
  if (!sessione) return "";
  const massimo = sessione.opzioni.massimo;
  return typeof massimo === "function" ? String(massimo() || "") : String(massimo || "");
}

function isoBozza() {
  if (!sessione) return "";
  return dataISO(sessione.anno, sessione.mese, sessione.giorno);
}

function impostaBozza(parti) {
  if (!sessione) return;
  const vincolate = vincolaParti(parti, { massimo: massimoSessione });
  sessione.anno = vincolate.anno;
  sessione.mese = vincolate.mese;
  sessione.giorno = vincolate.giorno;
  aggiornaDialog();
}

function scorciatoieSessione() {
  if (!sessione) return [];
  return sessione.opzioni.profilo === "futuro" ? SCORCIATOIE_FUTURO : SCORCIATOIE_PASSATO;
}

function aggiornaDialog() {
  if (!dialog || !sessione) return;
  const iso = isoBozza();
  dialog.querySelector("[data-data-titolo]").textContent = sessione.opzioni.titolo || "Data";
  dialog.querySelector("[data-data-anteprima]").textContent = formattaDataItaliana(iso);
  dialog.querySelector("[data-data-giorno]").textContent = dueCifre(sessione.giorno);
  dialog.querySelector("[data-data-mese]").textContent = MESI_BREVI[sessione.mese - 1];
  dialog.querySelector("[data-data-anno]").textContent = String(sessione.anno);

  const contenitore = dialog.querySelector("[data-data-scorciatoie]");
  contenitore.replaceChildren();
  scorciatoieSessione().forEach((voce) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "data-scorciatoia";
    tasto.dataset.giorni = String(voce.giorni);
    tasto.textContent = voce.etichetta;
    const isoScorciatoia = isoConOffset(voce.giorni);
    const massimo = massimoSessione();
    tasto.disabled = Boolean(massimo && isoScorciatoia > massimo);
    tasto.setAttribute("aria-pressed", String(isoScorciatoia === iso));
    contenitore.appendChild(tasto);
  });

  const svuota = dialog.querySelector("[data-data-svuota]");
  svuota.hidden = sessione.opzioni.obbligatoria !== false;

  const limiti = limitiAnno();
  dialog.querySelector('[data-data-passo="anno"][data-delta="-1"]').disabled = sessione.anno <= limiti.minimo;
  dialog.querySelector('[data-data-passo="anno"][data-delta="1"]').disabled = sessione.anno >= limiti.massimo;
}

function chiudiModale() {
  sessione = null;
  if (dialog?.open) dialog.close();
}

function confermaModale(iso) {
  if (!sessione) return;
  const input = sessione.input;
  input.value = iso;
  aggiornaLancioData(input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  chiudiModale();
}

function assicuratiDialog() {
  if (dialog) return dialog;
  dialog = document.createElement("dialog");
  dialog.className = "data-modale";
  dialog.setAttribute("aria-labelledby", "data-modale-titolo");
  dialog.innerHTML = `
    <div class="data-modale-testata">
      <h2 id="data-modale-titolo" data-data-titolo>Data</h2>
      <button type="button" class="data-modale-annulla" data-data-azione="annulla">ANNULLA</button>
    </div>
    <p class="data-modale-anteprima" data-data-anteprima aria-live="polite"></p>
    <div class="data-modale-scorciatoie" data-data-scorciatoie></div>
    <div class="data-modale-stepper">
      <div class="data-modale-colonna">
        <span class="data-modale-etichetta">Giorno</span>
        <button type="button" class="data-modale-passo" data-data-passo="giorno" data-delta="1" aria-label="Giorno successivo">▲</button>
        <strong class="data-modale-valore" data-data-giorno>01</strong>
        <button type="button" class="data-modale-passo" data-data-passo="giorno" data-delta="-1" aria-label="Giorno precedente">▼</button>
      </div>
      <div class="data-modale-colonna">
        <span class="data-modale-etichetta">Mese</span>
        <button type="button" class="data-modale-passo" data-data-passo="mese" data-delta="1" aria-label="Mese successivo">▲</button>
        <strong class="data-modale-valore" data-data-mese>GEN</strong>
        <button type="button" class="data-modale-passo" data-data-passo="mese" data-delta="-1" aria-label="Mese precedente">▼</button>
      </div>
      <div class="data-modale-colonna">
        <span class="data-modale-etichetta">Anno</span>
        <button type="button" class="data-modale-passo" data-data-passo="anno" data-delta="1" aria-label="Anno successivo">▲</button>
        <strong class="data-modale-valore" data-data-anno>2026</strong>
        <button type="button" class="data-modale-passo" data-data-passo="anno" data-delta="-1" aria-label="Anno precedente">▼</button>
      </div>
    </div>
    <div class="data-modale-azioni">
      <button type="button" class="btn ghost data-modale-svuota" data-data-svuota hidden>Svuota</button>
      <button type="button" class="btn primary data-modale-conferma" data-data-azione="conferma">Conferma</button>
    </div>
  `;
  dialog.addEventListener("click", (event) => {
    const tasto = event.target.closest("button");
    if (!tasto || !sessione) return;
    if (tasto.dataset.dataAzione === "annulla") {
      chiudiModale();
      return;
    }
    if (tasto.dataset.dataAzione === "conferma") {
      confermaModale(isoBozza());
      return;
    }
    if (tasto.hasAttribute("data-data-svuota")) {
      confermaModale("");
      return;
    }
    if (tasto.dataset.giorni !== undefined) {
      if (tasto.disabled) return;
      const parti = partiDaISO(isoConOffset(Number(tasto.dataset.giorni)));
      if (parti) impostaBozza(parti);
      return;
    }
    if (tasto.dataset.dataPasso) {
      if (tasto.disabled) return;
      impostaBozza(avanzaParte(sessione, tasto.dataset.dataPasso, Number(tasto.dataset.delta), {
        massimo: massimoSessione,
      }));
    }
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiModale();
  });
  document.body.appendChild(dialog);
  return dialog;
}

export function apriModaleData(input, opzioni = {}) {
  if (!input || input.disabled || !modalitaBanco()) return;
  const finestra = assicuratiDialog();
  if (finestra.open) return;
  const massimo = typeof opzioni.massimo === "function" ? opzioni.massimo() : opzioni.massimo;
  const iniziale = partiDaISO(input.value)
    || partiDaISO(massimo && isoConOffset(0) > massimo ? massimo : isoConOffset(0))
    || oggiLocale();
  const vincolate = vincolaParti(iniziale, { massimo });
  sessione = {
    input,
    opzioni,
    anno: vincolate.anno,
    mese: vincolate.mese,
    giorno: vincolate.giorno,
  };
  aggiornaDialog();
  finestra.showModal();
}

export function collegaModaleData(input, opzioni = {}) {
  if (!input || campiCollegati.has(input)) return;
  campiCollegati.set(input, opzioni);
  input.dataset.modaleData = "collegato";
  const lancio = pulsanteLancio(input);
  if (lancio) {
    lancio.classList.add("scelta-lancio", "data-lancio");
    lancio.setAttribute("aria-haspopup", "dialog");
    lancio.addEventListener("click", () => {
      if (!modalitaBanco() || input.disabled || lancio.disabled) return;
      apriModaleData(input, campiCollegati.get(input) || opzioni);
    });
  }
  const sincronizza = () => aggiornaLancioData(input);
  input.addEventListener("input", sincronizza);
  input.addEventListener("change", sincronizza);
  new MutationObserver(sincronizza).observe(input, { attributes: true, attributeFilter: ["disabled"] });
  aggiornaLancioData(input);
}

export function initModaleData() {
  assicuratiDialog();
}
