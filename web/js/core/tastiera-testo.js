/** Tastiera testo condivisa: modale + qwerty.js. */

import { alCambioTastiera, montaTastieraQwerty } from "./qwerty.js?v=20261207-2";

const MASSIMO_RECENTI = 6;
const MASSIMO_PREDEFINITO = 64;

let dialogo = null;
let sessione = null;
let ignoraFocusFino = 0;

function modalitaBanco() {
  return document.body.dataset.modalita === "banco";
}

function tastieraAttiva(opzioni) {
  return !opzioni?.soloBanco || modalitaBanco();
}

function massimoDaCampo(input, opzioni) {
  if (Number.isFinite(opzioni?.massimo) && opzioni.massimo > 0) return opzioni.massimo;
  return input.maxLength > 0 ? input.maxLength : MASSIMO_PREDEFINITO;
}

function normalizzaTesto(valore, massimo, consentiSpazio) {
  const testo = String(valore ?? "").toLocaleUpperCase("it");
  const pulito = consentiSpazio
    ? testo.replace(/[^A-Z0-9 /-]/g, "").replace(/\s+/g, " ")
    : testo.replace(/[^A-Z0-9/-]/g, "");
  return pulito.slice(0, massimo);
}

function leggiRecenti(chiave, massimo, consentiSpazio) {
  if (!chiave) return [];
  try {
    const dati = JSON.parse(localStorage.getItem(chiave) || "[]");
    if (!Array.isArray(dati)) return [];
    return dati
      .map((voce) => normalizzaTesto(voce, massimo, consentiSpazio).trim())
      .filter(Boolean)
      .slice(0, MASSIMO_RECENTI);
  } catch {
    return [];
  }
}

function registraRecente(chiave, valore, massimo, consentiSpazio) {
  if (!chiave) return;
  const pulito = normalizzaTesto(valore, massimo, consentiSpazio).trim();
  if (!pulito) return;
  const recenti = [pulito, ...leggiRecenti(chiave, massimo, consentiSpazio).filter((voce) => voce !== pulito)]
    .slice(0, MASSIMO_RECENTI);
  try {
    localStorage.setItem(chiave, JSON.stringify(recenti));
  } catch {
    /* il testo resta nel campo anche se l'elenco non si salva */
  }
}

function aggiornaDisplay() {
  const display = dialogo?.querySelector("[data-testo-display]");
  if (!display || !sessione) return;
  const vuoto = !sessione.testo;
  display.textContent = vuoto ? (sessione.segnaposto || sessione.titolo) : sessione.testo;
  display.dataset.vuoto = String(vuoto);
}

function applicaAlCampo() {
  if (!sessione?.applicaSubito || !sessione.input) return;
  sessione.input.value = sessione.testo;
  sessione.input.dispatchEvent(new Event("input", { bubbles: true }));
}

function aggiungiCarattere(carattere) {
  if (!sessione) return;
  if (carattere === " " && (!sessione.consentiSpazio || !sessione.testo || sessione.testo.endsWith(" "))) {
    return;
  }
  if (sessione.testo.length >= sessione.massimo) return;
  sessione.testo += carattere;
  aggiornaDisplay();
  applicaAlCampo();
}

function costruisciTastiera() {
  const contenitore = dialogo?.querySelector("[data-testo-tastiera]");
  if (!contenitore) return;
  const tastiExtra = [
    { testo: "-", onClick: () => aggiungiCarattere("-") },
    { testo: "/", onClick: () => aggiungiCarattere("/") },
  ];
  if (sessione?.consentiSpazio) {
    tastiExtra.push({
      testo: "SPAZIO",
      classe: "qwerty-spazio",
      ariaLabel: "Spazio",
      onClick: () => aggiungiCarattere(" "),
    });
  }
  tastiExtra.push(
    {
      testo: "C",
      ariaLabel: "Cancella tutto",
      onClick: () => {
        if (!sessione) return;
        sessione.testo = "";
        aggiornaDisplay();
        applicaAlCampo();
      },
    },
    {
      testo: "CANC",
      classe: "qwerty-canc",
      ariaLabel: "Cancella carattere",
      onClick: () => {
        if (!sessione) return;
        sessione.testo = sessione.testo.slice(0, -1);
        aggiornaDisplay();
        applicaAlCampo();
      },
    },
  );
  montaTastieraQwerty(contenitore, {
    classeTasto: "paesi-tasto",
    onLettera: (lettera) => aggiungiCarattere(lettera),
    tastiExtra,
  });
  const cifre = document.createElement("div");
  cifre.className = "qwerty-riga";
  cifre.dataset.riga = "extra";
  "1234567890".split("").forEach((cifra) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-tasto";
    tasto.textContent = cifra;
    tasto.addEventListener("click", () => aggiungiCarattere(cifra));
    cifre.appendChild(tasto);
  });
  const extra = contenitore.querySelector('[data-riga="extra"]');
  if (extra) contenitore.insertBefore(cifre, extra);
  else contenitore.appendChild(cifre);
}

function disegnaRecenti() {
  const contenitore = dialogo.querySelector("[data-testo-recenti]");
  contenitore.replaceChildren();
  const recenti = leggiRecenti(sessione.chiaveRecenti, sessione.massimo, sessione.consentiSpazio);
  contenitore.hidden = recenti.length === 0;
  recenti.forEach((testo) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-scorciatoia";
    tasto.textContent = testo;
    tasto.addEventListener("click", () => {
      sessione.testo = testo;
      aggiornaDisplay();
      applicaAlCampo();
      chiudiTastiera(true);
    });
    contenitore.appendChild(tasto);
  });
}

function chiudiTastiera(conferma) {
  if (!dialogo?.open || !sessione) return;
  ignoraFocusFino = Date.now() + 500;
  const { input, chiaveRecenti, massimo, consentiSpazio, valoreIniziale, applicaSubito } = sessione;
  if (input) {
    if (conferma) {
      const valore = normalizzaTesto(sessione.testo, massimo, consentiSpazio).trim();
      input.value = valore;
      if (valore) registraRecente(chiaveRecenti, valore, massimo, consentiSpazio);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (applicaSubito) {
      input.value = valoreIniziale;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    input.blur();
  }
  dialogo.close();
  sessione = null;
}

function assicuratiDialogo() {
  if (dialogo) return dialogo;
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
  annulla.addEventListener("click", () => chiudiTastiera(false));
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
  conferma.addEventListener("click", () => chiudiTastiera(true));
  azioni.appendChild(conferma);

  dialog.append(testata, display, recenti, tastiera, azioni);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiTastiera(false);
  });
  document.body.appendChild(dialog);
  dialogo = dialog;
  alCambioTastiera(() => {
    if (dialogo?.open) costruisciTastiera();
  });
  return dialog;
}

function apriTastiera(input, opzioni) {
  if (!input || input.disabled || !tastieraAttiva(opzioni)) return;
  const dialog = assicuratiDialogo();
  if (dialog.open && sessione?.input === input) return;
  if (dialog.open) chiudiTastiera(false);
  const massimo = massimoDaCampo(input, opzioni);
  const consentiSpazio = Boolean(opzioni.spazio);
  sessione = {
    input,
    titolo: opzioni.titolo || "Inserisci testo",
    segnaposto: opzioni.segnaposto || "",
    chiaveRecenti: opzioni.chiaveRecenti || "",
    massimo,
    consentiSpazio,
    applicaSubito: Boolean(opzioni.applicaSubito),
    valoreIniziale: input.value,
    testo: normalizzaTesto(input.value, massimo, consentiSpazio),
  };
  dialog.querySelector("#tastiera-testo-titolo").textContent = sessione.titolo;
  costruisciTastiera();
  aggiornaDisplay();
  disegnaRecenti();
  dialog.showModal();
}

function aggiornaCampoTouch(input, opzioni) {
  if (!input) return;
  if (tastieraAttiva(opzioni)) {
    input.readOnly = true;
    input.inputMode = "none";
    input.autocomplete = "off";
    input.setAttribute("aria-haspopup", "dialog");
    return;
  }
  input.readOnly = false;
  input.removeAttribute("inputmode");
  input.removeAttribute("aria-haspopup");
}

export function collegaTastieraTesto(input, opzioni = {}) {
  if (!input || input.dataset.tastieraTesto === "collegato") return;
  input.dataset.tastieraTesto = "collegato";
  aggiornaCampoTouch(input, opzioni);
  if (opzioni.soloBanco) {
    new MutationObserver(() => aggiornaCampoTouch(input, opzioni)).observe(document.body, {
      attributes: true,
      attributeFilter: ["data-modalita"],
    });
  }
  input.addEventListener("pointerdown", (event) => {
    if (!tastieraAttiva(opzioni) || input.disabled) return;
    event.preventDefault();
  });
  input.addEventListener("pointerup", (event) => {
    if (!tastieraAttiva(opzioni) || input.disabled) return;
    event.preventDefault();
    apriTastiera(input, opzioni);
  });
  input.addEventListener("focus", () => {
    if (!tastieraAttiva(opzioni)) return;
    if (Date.now() < ignoraFocusFino) {
      input.blur();
      return;
    }
    apriTastiera(input, opzioni);
  });
  input.addEventListener("keydown", (event) => {
    if (!tastieraAttiva(opzioni) || event.key === "Tab") return;
    event.preventDefault();
  });
}
