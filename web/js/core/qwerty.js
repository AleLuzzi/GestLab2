/** Tastiera lettere condivisa: QWERTY oppure ordine alfabetico. */

const CHIAVE_ALFABETO = "gestlab-tastiera-alfabetica";
const ascoltatori = new Set();

export const RIGHE_QWERTY = [
  "QWERTYUIOP".split(""),
  "ASDFGHJKL".split(""),
  "ZXCVBNM".split(""),
];

export const RIGHE_ALFABETO = [
  "ABCDEFGHIJKLM".split(""),
  "NOPQRSTUVWXYZ".split(""),
];

export function tastieraAlfabetica() {
  try {
    return localStorage.getItem(CHIAVE_ALFABETO) === "true";
  } catch {
    return false;
  }
}

/**
 * @param {boolean} attiva
 */
export function impostaTastieraAlfabetica(attiva) {
  const valore = Boolean(attiva);
  try {
    localStorage.setItem(CHIAVE_ALFABETO, String(valore));
  } catch {
    /* la scelta resta valida per le tastiere già aperte in questa schermata */
  }
  ascoltatori.forEach((ascolta) => ascolta(valore));
}

/**
 * @param {(alfabetica: boolean) => void} ascolta
 */
export function alCambioTastiera(ascolta) {
  ascoltatori.add(ascolta);
}

export function initPreferenzaTastiera() {
  const input = document.getElementById("config-tastiera-alfabetica");
  if (!input || input.dataset.collegato === "si") return;
  input.dataset.collegato = "si";
  input.checked = tastieraAlfabetica();
  input.addEventListener("change", () => impostaTastieraAlfabetica(input.checked));
}

/**
 * @param {HTMLElement} contenitore
 * @param {{
 *   classeTasto?: string,
 *   onLettera?: (lettera: string, tasto: HTMLButtonElement) => void,
 *   tastiExtra?: Array<{
 *     testo: string,
 *     classe?: string,
 *     ariaLabel?: string,
 *     onClick: () => void,
 *   }>,
 * }} [opzioni]
 */
export function montaTastieraQwerty(contenitore, opzioni = {}) {
  const classeTasto = opzioni.classeTasto || "qwerty-tasto";
  const alfabetica = tastieraAlfabetica();
  contenitore.replaceChildren();
  contenitore.classList.add("qwerty");
  contenitore.classList.toggle("qwerty-alfabeto", alfabetica);
  const righe = alfabetica ? RIGHE_ALFABETO : RIGHE_QWERTY;
  righe.forEach((riga, indice) => {
    const fascia = document.createElement("div");
    fascia.className = "qwerty-riga";
    fascia.dataset.riga = String(indice + 1);
    riga.forEach((lettera) => {
      const tasto = document.createElement("button");
      tasto.type = "button";
      tasto.className = classeTasto;
      tasto.dataset.lettera = lettera;
      tasto.textContent = lettera;
      if (opzioni.onLettera) {
        tasto.addEventListener("click", () => opzioni.onLettera(lettera, tasto));
      }
      fascia.appendChild(tasto);
    });
    contenitore.appendChild(fascia);
  });
  if (!opzioni.tastiExtra?.length) return;
  const extra = document.createElement("div");
  extra.className = "qwerty-riga";
  extra.dataset.riga = "extra";
  opzioni.tastiExtra.forEach((voce) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = voce.classe ? `${classeTasto} ${voce.classe}` : classeTasto;
    tasto.textContent = voce.testo;
    if (voce.ariaLabel) tasto.setAttribute("aria-label", voce.ariaLabel);
    tasto.addEventListener("click", voce.onClick);
    extra.appendChild(tasto);
  });
  contenitore.appendChild(extra);
}
