/** Scheletro unico per le scelte a pulsanti: griglia fissa, filtro QWERTY, niente scroll. */

import { alCambioTastiera, montaTastieraQwerty } from "./qwerty.js?v=20261207-2";

const PER_PAGINA = 12;
const ABITUALI = 8;
const PREFISSO_FREQUENZA = "gestlab-frequenza-scelta:";

let dialog = null;
let sessione = null;

/**
 * @param {string} testo
 * @returns {string}
 */
export function letteraIniziale(testo) {
  const base = String(testo ?? "")
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleUpperCase("it");
  const carattere = base.charAt(0);
  return /[A-Z]/.test(carattere) ? carattere : "#";
}

/**
 * @param {Array<{ id: string, etichetta: string }>} elementi
 * @param {Record<string, number>} frequenza
 * @param {{ lettera?: string|null, pagina?: number, perPagina?: number, abituali?: number }} [opzioni]
 */
export function vociDaMostrare(elementi, frequenza, opzioni = {}) {
  const perPagina = opzioni.perPagina ?? PER_PAGINA;
  const abituali = opzioni.abituali ?? ABITUALI;
  const lettera = opzioni.lettera ?? null;
  const ordinati = [...elementi].sort((a, b) => {
    const diff = (Number(frequenza[b.id]) || 0) - (Number(frequenza[a.id]) || 0);
    if (diff) return diff;
    return a.etichetta.localeCompare(b.etichetta, "it", { sensitivity: "base" });
  });
  const fonte = lettera
    ? ordinati.filter((voce) => letteraIniziale(voce.etichetta) === lettera)
    : ordinati.slice(0, abituali);
  const pagine = Math.max(1, Math.ceil(fonte.length / perPagina) || 1);
  const pagina = Math.min(Math.max(0, opzioni.pagina ?? 0), pagine - 1);
  const inizio = pagina * perPagina;
  return {
    voci: fonte.slice(inizio, inizio + perPagina),
    pagine,
    pagina,
    totale: fonte.length,
  };
}

function leggiFrequenza(chiave) {
  if (!chiave) return {};
  try {
    const dati = JSON.parse(localStorage.getItem(PREFISSO_FREQUENZA + chiave) || "{}");
    return dati && typeof dati === "object" ? dati : {};
  } catch {
    return {};
  }
}

function registraUso(chiave, ids) {
  if (!chiave || !ids.length) return;
  const dati = leggiFrequenza(chiave);
  ids.forEach((id) => {
    dati[id] = (Number(dati[id]) || 0) + 1;
  });
  try {
    localStorage.setItem(PREFISSO_FREQUENZA + chiave, JSON.stringify(dati));
  } catch {
    /* la scelta resta valida anche se il conteggio non si salva */
  }
}

function assicuratiDialog() {
  if (dialog) return dialog;
  dialog = document.createElement("dialog");
  dialog.id = "scelta-modale";
  dialog.className = "scelta-modale";
  dialog.setAttribute("aria-labelledby", "scelta-modale-titolo");

  const testata = document.createElement("div");
  testata.className = "scelta-testata";
  const titolo = document.createElement("h2");
  titolo.id = "scelta-modale-titolo";
  titolo.className = "scelta-titolo";
  const annulla = document.createElement("button");
  annulla.type = "button";
  annulla.className = "scelta-annulla";
  annulla.textContent = "ANNULLA";
  testata.append(titolo, annulla);

  const filtri = document.createElement("div");
  filtri.className = "scelta-filtri";
  const lato = document.createElement("div");
  lato.className = "scelta-filtri-lato";
  const abituali = document.createElement("button");
  abituali.type = "button";
  abituali.className = "scelta-abituali";
  abituali.textContent = "ABITUALI";
  const altro = document.createElement("button");
  altro.type = "button";
  altro.className = "scelta-lettera";
  altro.dataset.lettera = "#";
  altro.textContent = "#";
  altro.hidden = true;
  lato.append(abituali, altro);
  const alfabeto = document.createElement("div");
  alfabeto.className = "scelta-alfabeto";
  alfabeto.setAttribute("role", "group");
  alfabeto.setAttribute("aria-label", "Filtro lettere");
  montaTastieraQwerty(alfabeto, { classeTasto: "scelta-lettera" });
  filtri.append(lato, alfabeto);

  const stato = document.createElement("p");
  stato.className = "scelta-stato";
  stato.setAttribute("aria-live", "polite");

  const griglia = document.createElement("div");
  griglia.className = "scelta-griglia";
  griglia.setAttribute("role", "group");

  const pagine = document.createElement("div");
  pagine.className = "scelta-pagine";
  const indietro = document.createElement("button");
  indietro.type = "button";
  indietro.className = "scelta-pagina";
  indietro.dataset.delta = "-1";
  indietro.textContent = "< INDIETRO";
  const avanti = document.createElement("button");
  avanti.type = "button";
  avanti.className = "scelta-pagina";
  avanti.dataset.delta = "1";
  avanti.textContent = "AVANTI >";
  pagine.append(indietro, avanti);

  const conferma = document.createElement("button");
  conferma.type = "button";
  conferma.className = "scelta-conferma";
  conferma.textContent = "CONFERMA";

  dialog.append(testata, filtri, stato, griglia, pagine, conferma);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiScelta({ confermata: false, id: null, ids: [] });
  });
  dialog.addEventListener("click", (event) => {
    if (!sessione) return;
    const annullaTasto = event.target.closest(".scelta-annulla");
    if (annullaTasto) {
      chiudiScelta({ confermata: false, id: null, ids: [] });
      return;
    }
    const abitualiTasto = event.target.closest(".scelta-abituali");
    if (abitualiTasto) {
      sessione.lettera = null;
      sessione.pagina = 0;
      disegnaScelta();
      return;
    }
    const letteraTasto = event.target.closest(".scelta-lettera");
    if (letteraTasto && !letteraTasto.disabled) {
      sessione.lettera = letteraTasto.dataset.lettera || null;
      sessione.pagina = 0;
      disegnaScelta();
      return;
    }
    const voce = event.target.closest(".scelta-voce");
    if (voce) {
      const id = voce.dataset.id;
      if (!sessione.multipla) {
        registraUso(sessione.chiave, [id]);
        chiudiScelta({ confermata: true, id, ids: [id] });
        return;
      }
      if (sessione.selezionati.has(id)) sessione.selezionati.delete(id);
      else sessione.selezionati.add(id);
      disegnaScelta();
      return;
    }
    const paginaTasto = event.target.closest(".scelta-pagina");
    if (paginaTasto && !paginaTasto.disabled) {
      sessione.pagina += Number(paginaTasto.dataset.delta);
      disegnaScelta();
      return;
    }
    if (event.target.closest(".scelta-conferma") && !conferma.disabled) {
      const ids = [...sessione.selezionati];
      registraUso(sessione.chiave, ids);
      chiudiScelta({ confermata: true, id: null, ids });
    }
  });
  document.body.appendChild(dialog);
  return dialog;
}

function chiudiScelta(risultato) {
  if (!sessione || sessione.chiusa) return;
  const attiva = sessione;
  attiva.chiusa = true;
  sessione = null;
  dialog.close();
  attiva.ritorno?.focus?.();
  attiva.resolve(risultato);
}

function disegnaScelta() {
  if (!sessione) return;
  const { elementi, frequenza, lettera } = sessione;
  const vista = vociDaMostrare(elementi, frequenza, {
    lettera,
    pagina: sessione.pagina,
  });
  sessione.pagina = vista.pagina;

  const presenti = new Set(elementi.map((voce) => letteraIniziale(voce.etichetta)));
  dialog.querySelectorAll(".scelta-lettera").forEach((tasto) => {
    const attiva = tasto.dataset.lettera === lettera;
    tasto.setAttribute("aria-pressed", String(attiva));
    tasto.disabled = !presenti.has(tasto.dataset.lettera);
    if (tasto.dataset.lettera === "#") tasto.hidden = !presenti.has("#");
  });
  dialog.querySelector(".scelta-abituali").setAttribute("aria-pressed", String(lettera === null));

  const griglia = dialog.querySelector(".scelta-griglia");
  griglia.replaceChildren();
  if (vista.totale === 0) {
    const vuoto = document.createElement("p");
    vuoto.className = "scelta-vuoto";
    vuoto.textContent = lettera
      ? `Nessun elemento con la lettera ${lettera}.`
      : "Nessun elemento disponibile.";
    griglia.appendChild(vuoto);
  } else {
    vista.voci.forEach((voce) => {
      const tasto = document.createElement("button");
      tasto.type = "button";
      tasto.className = "scelta-voce";
      tasto.dataset.id = voce.id;
      tasto.textContent = voce.etichetta;
      if (sessione.multipla) {
        const premuto = sessione.selezionati.has(voce.id);
        tasto.setAttribute("aria-pressed", String(premuto));
      }
      griglia.appendChild(tasto);
    });
  }

  const indietro = dialog.querySelector('[data-delta="-1"]');
  const avanti = dialog.querySelector('[data-delta="1"]');
  const piuPagine = vista.pagine > 1;
  indietro.disabled = !piuPagine || vista.pagina === 0;
  avanti.disabled = !piuPagine || vista.pagina >= vista.pagine - 1;
  indietro.setAttribute(
    "aria-label",
    `Pagina precedente, pagina ${vista.pagina + 1} di ${vista.pagine}`,
  );
  avanti.setAttribute(
    "aria-label",
    `Pagina successiva, pagina ${vista.pagina + 1} di ${vista.pagine}`,
  );

  const conferma = dialog.querySelector(".scelta-conferma");
  conferma.hidden = !sessione.multipla;
  conferma.disabled = sessione.selezionati.size === 0;

  const zona = lettera ? `Lettera ${lettera}` : "Abituali";
  dialog.querySelector(".scelta-stato").textContent =
    `${zona}, pagina ${vista.pagina + 1} di ${vista.pagine}, ${vista.totale} elementi`;
}

/**
 * @param {{
 *   titolo: string,
 *   elementi: Array<{ id: string|number, etichetta: string }>,
 *   multipla?: boolean,
 *   selezionati?: Array<string|number>,
 *   frequenzaChiave?: string,
 * }} opzioni
 * @returns {Promise<{ confermata: boolean, id: string|null, ids: string[] }>}
 */
export function apriSceltaModale(opzioni) {
  if (sessione) {
    chiudiScelta({ confermata: false, id: null, ids: [] });
  }
  const finestra = assicuratiDialog();
  return new Promise((resolve) => {
    const elementi = (opzioni.elementi || [])
      .filter((voce) => voce && voce.id !== undefined && voce.id !== null && String(voce.id) !== "")
      .map((voce) => ({
        id: String(voce.id),
        etichetta: String(voce.etichetta || voce.id).trim() || String(voce.id),
      }));
    sessione = {
      resolve,
      ritorno: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      chiave: opzioni.frequenzaChiave || "",
      elementi,
      frequenza: leggiFrequenza(opzioni.frequenzaChiave || ""),
      multipla: Boolean(opzioni.multipla),
      selezionati: new Set((opzioni.selezionati || []).map((id) => String(id))),
      lettera: null,
      pagina: 0,
      chiusa: false,
    };
    finestra.querySelector(".scelta-titolo").textContent = opzioni.titolo;
    finestra.querySelector(".scelta-griglia").setAttribute("aria-label", opzioni.titolo);
    disegnaScelta();
    finestra.showModal();
  });
}

alCambioTastiera(() => {
  const alfabeto = dialog?.querySelector(".scelta-alfabeto");
  if (!alfabeto) return;
  montaTastieraQwerty(alfabeto, { classeTasto: "scelta-lettera" });
  if (sessione) disegnaScelta();
});
