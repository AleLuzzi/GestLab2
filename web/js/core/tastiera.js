const MASSIMO_UNITA = 999_999_999_999;
const INCREMENTI_GRAMMI = [
  { grammi: 100, etichetta: "+100 g" },
  { grammi: 500, etichetta: "+500 g" },
  { grammi: 1000, etichetta: "+1 kg" },
];

function insetTastiera() {
  const viewport = window.visualViewport;
  if (!viewport) return 0;
  return Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
}

export function aggiungiCifra(valore, cifra, massimo = MASSIMO_UNITA) {
  const cifraNumero = Number(cifra);
  if (!Number.isInteger(cifraNumero) || cifraNumero < 0 || cifraNumero > 9) return valore;
  const successivo = valore * 10 + cifraNumero;
  return successivo > massimo ? valore : successivo;
}

export function aggiungiDueZeri(valore, massimo = MASSIMO_UNITA) {
  const successivo = valore * 100;
  return successivo > massimo ? valore : successivo;
}

export function aggiungiTreZeri(valore, massimo = MASSIMO_UNITA) {
  const successivo = valore * 1000;
  return successivo > massimo ? valore : successivo;
}

export function cancellaCifra(valore) {
  return Math.floor(Math.max(0, Number(valore) || 0) / 10);
}

export function aggiungiCifraTesto(valore, cifra, massimo = Infinity) {
  const testo = String(valore ?? "");
  if (!/^\d$/.test(String(cifra)) || testo.length >= massimo) return testo;
  return `${testo}${cifra}`;
}

export function cancellaCarattereTesto(valore) {
  return String(valore ?? "").slice(0, -1);
}

export function sommaUnita(valore, delta, massimo = MASSIMO_UNITA) {
  const somma = (Number(valore) || 0) + delta;
  if (somma <= 0) return 0;
  return Math.min(massimo, somma);
}

export function formattaPesoDaGrammi(grammi) {
  const testo = new Intl.NumberFormat("it-IT", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format((Number(grammi) || 0) / 1000);
  return `${testo} kg`;
}

export function formattaPezzi(pezzi) {
  const testo = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 }).format(Number(pezzi) || 0);
  return `${testo} pz`;
}

export function modoQuantita(unita) {
  const normalizzata = String(unita ?? "kg").trim().toLocaleLowerCase("it");
  if (normalizzata === "pz" || normalizzata === "pezzo" || normalizzata === "pezzi") return "pz";
  if (normalizzata === "kg" || normalizzata === "g" || normalizzata === "") return "kg";
  return "decimale";
}

function numeroLocalizzato(value) {
  let testo = String(value).trim().replace(/[\s\u00a0\u202f]/g, "");
  const virgola = testo.lastIndexOf(",");
  const punto = testo.lastIndexOf(".");
  if (virgola >= 0 && punto >= 0) {
    testo = virgola > punto
      ? testo.replaceAll(".", "").replace(",", ".")
      : testo.replaceAll(",", "");
  } else if (virgola >= 0) {
    testo = testo.replace(",", ".");
  }
  return Number(testo);
}

export function unitaIntereDaValore(value, modo) {
  if (value === null || value === undefined || String(value).trim() === "") return 0;
  const numero = typeof value === "number" ? value : numeroLocalizzato(value);
  if (!Number.isFinite(numero) || numero < 0) return 0;
  return modo === "pz" ? Math.round(numero) : Math.round(numero * 1000);
}

let dialogo = null;
let sessione = null;
let ignoraFocusFino = 0;

function massimoDaCampo(input, modo) {
  const max = Number(input.max);
  if (!Number.isFinite(max) || max <= 0) return MASSIMO_UNITA;
  return modo === "pz" ? Math.round(max) : Math.round(max * 1000);
}

function leggiUnitaIntere(input, modo) {
  const grezzo = String(input.value ?? "").trim();
  if (grezzo === "") return 0;
  if (
    input.type === "number"
    && !grezzo.includes(",")
    && Number.isFinite(input.valueAsNumber)
  ) {
    return unitaIntereDaValore(input.valueAsNumber, modo);
  }
  return unitaIntereDaValore(grezzo, modo);
}

function testoValoreQuantitaCampo(unitaIntere, modo, input) {
  if (modo === "pz") return String(unitaIntere);
  const valore = (Number(unitaIntere) || 0) / 1000;
  if (input?.type === "number") return valore.toFixed(3);
  return new Intl.NumberFormat("it-IT", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(valore);
}

function testoQuantita(unitaIntere, modo, suffisso) {
  if (modo === "pz") return formattaPezzi(unitaIntere);
  if (modo === "kg") return formattaPesoDaGrammi(unitaIntere);
  const testo = new Intl.NumberFormat("it-IT", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format((Number(unitaIntere) || 0) / 1000);
  return `${testo} ${suffisso}`;
}

function aggiornaDisplay() {
  if (!dialogo || !sessione) return;
  dialogo.querySelector("[data-tastiera-display]").textContent = sessione.modalitaTesto
    ? sessione.testo || " "
    : testoQuantita(sessione.unitaIntere, sessione.modo, sessione.suffisso);
  const aiuto = dialogo.querySelector("[data-tastiera-aiuto]");
  if (sessione.modalitaTesto) aiuto.textContent = "Inserisci il numero del documento con i tasti numerici.";
  else if (sessione.modo === "pz") aiuto.textContent = "Ogni cifra è un pezzo.";
  else if (sessione.modo === "kg") aiuto.textContent = "Ogni cifra è un grammo. 1 2 5 0 diventa 1,250 kg.";
  else aiuto.textContent = "Ogni cifra sposta la virgola. Non serve il tasto separatore.";
  dialogo.querySelector("[data-tastiera-incrementi]").hidden =
    sessione.modalitaTesto || sessione.modo !== "kg";
  dialogo.querySelector("[data-tastiera-zeri]").hidden = sessione.modalitaTesto;
}

function scriviCampo() {
  const { input, unitaIntere, modo } = sessione;
  if (sessione.modalitaTesto) {
    input.value = sessione.testo;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const minimo = Number(input.min);
  const accettaZero = minimo === 0;
  if (unitaIntere === 0 && !accettaZero) {
    input.value = "";
  } else if (modo === "pz") {
    input.value = String(unitaIntere);
  } else {
    input.value = testoValoreQuantitaCampo(unitaIntere, modo, input);
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function chiudiTastiera() {
  ignoraFocusFino = Date.now() + 500;
  sessione?.input?.blur();
  dialogo?.close();
  sessione = null;
}

function apriTastieraQuantita(input, opzioni) {
  const dialog = assicuratiDialogo();
  if (dialog.open && sessione?.input === input) return;
  if (dialog.open) chiudiTastiera();
  const modalitaTesto = opzioni.modalita === "testo";
  const unita = typeof opzioni.unita === "function" ? opzioni.unita() : opzioni.unita;
  const modo = modoQuantita(unita);
  const suffisso = modo === "pz" ? "pz" : modo === "kg" ? "kg" : String(unita || "kg").trim();
  dialog.setAttribute("aria-label", modalitaTesto ? "Tastiera numero documento" : "Tastiera quantità");
  sessione = {
    input,
    modalitaTesto,
    modo,
    suffisso,
    testo: input.value,
    massimoCaratteri: input.maxLength > 0 ? input.maxLength : Infinity,
    unitaIntere: leggiUnitaIntere(input, modo),
    massimo: massimoDaCampo(input, modo),
  };
  aggiornaDisplay();
  dialog.showModal();
}

function assicuratiDialogo() {
  if (dialogo) return dialogo;
  const dialog = document.createElement("dialog");
  dialog.className = "tastiera-quantita";
  dialog.setAttribute("aria-label", "Tastiera quantità");
  dialog.innerHTML = `
    <p class="tastiera-display" data-tastiera-display aria-live="polite">0,000 kg</p>
    <p class="tastiera-aiuto" data-tastiera-aiuto></p>
    <div class="tastiera-incrementi" data-tastiera-incrementi>
      ${INCREMENTI_GRAMMI.map((voce) =>
        `<button type="button" class="tastiera-tasto tastiera-incremento" data-incremento="${voce.grammi}">${voce.etichetta}</button>`,
      ).join("")}
    </div>
    <div class="tastiera-griglia">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((cifra) =>
        `<button type="button" class="tastiera-tasto" data-cifra="${cifra}">${cifra}</button>`,
      ).join("")}
      <button type="button" class="tastiera-tasto tastiera-azione" data-azione="azzera">C</button>
      <button type="button" class="tastiera-tasto" data-cifra="0">0</button>
      <button type="button" class="tastiera-tasto tastiera-azione" data-azione="cancella" aria-label="Cancella cifra">Canc</button>
    </div>
    <div class="tastiera-zeri-riga" data-tastiera-zeri>
      <button type="button" class="tastiera-tasto tastiera-zeri" data-azione="due-zeri" aria-label="Aggiungi due zeri">00</button>
      <button type="button" class="tastiera-tasto tastiera-zeri" data-azione="tre-zeri" aria-label="Aggiungi tre zeri">000</button>
    </div>
    <div class="tastiera-comandi">
      <button type="button" class="btn ghost" data-azione="annulla">Annulla</button>
      <button type="button" class="btn primary" data-azione="conferma">Conferma</button>
    </div>
  `;
  dialog.addEventListener("click", (event) => {
    const tasto = event.target.closest("button");
    if (!tasto || !sessione) return;
    if (tasto.dataset.cifra !== undefined) {
      if (sessione.modalitaTesto) {
        sessione.testo = aggiungiCifraTesto(
          sessione.testo,
          tasto.dataset.cifra,
          sessione.massimoCaratteri,
        );
      } else {
        sessione.unitaIntere = aggiungiCifra(sessione.unitaIntere, tasto.dataset.cifra, sessione.massimo);
      }
    } else if (tasto.dataset.incremento !== undefined) {
      sessione.unitaIntere = sommaUnita(
        sessione.unitaIntere,
        Number(tasto.dataset.incremento),
        sessione.massimo,
      );
    } else if (tasto.dataset.azione === "due-zeri") {
      sessione.unitaIntere = aggiungiDueZeri(sessione.unitaIntere, sessione.massimo);
    } else if (tasto.dataset.azione === "tre-zeri") {
      sessione.unitaIntere = aggiungiTreZeri(sessione.unitaIntere, sessione.massimo);
    } else if (tasto.dataset.azione === "cancella") {
      if (sessione.modalitaTesto) sessione.testo = cancellaCarattereTesto(sessione.testo);
      else sessione.unitaIntere = cancellaCifra(sessione.unitaIntere);
    } else if (tasto.dataset.azione === "azzera") {
      if (sessione.modalitaTesto) sessione.testo = "";
      else sessione.unitaIntere = 0;
    } else if (tasto.dataset.azione === "annulla") {
      chiudiTastiera();
      return;
    } else if (tasto.dataset.azione === "conferma") {
      scriviCampo();
      chiudiTastiera();
      return;
    }
    aggiornaDisplay();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiTastiera();
  });
  document.body.appendChild(dialog);
  dialogo = dialog;
  return dialog;
}

export function collegaTastieraQuantita(input, opzioni = {}) {
  if (!input || input.dataset.tastieraQuantita === "collegato") return;
  input.dataset.tastieraQuantita = "collegato";
  input.readOnly = true;
  input.inputMode = "none";
  input.autocomplete = "off";
  input.setAttribute("aria-haspopup", "dialog");
  input.addEventListener("pointerdown", (event) => {
    event.preventDefault();
  });
  input.addEventListener("pointerup", (event) => {
    event.preventDefault();
    apriTastieraQuantita(input, opzioni);
  });
  input.addEventListener("focus", () => {
    if (Date.now() < ignoraFocusFino) {
      input.blur();
      return;
    }
    apriTastieraQuantita(input, opzioni);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Tab") return;
    event.preventDefault();
  });
  input.addEventListener("wheel", (event) => event.preventDefault(), { passive: false });
}

export function initTastieraVirtuale() {
  assicuratiDialogo();
  const aggiorna = () => {
    document.documentElement.style.setProperty("--keyboard-inset", `${insetTastiera()}px`);
  };
  aggiorna();
  window.visualViewport?.addEventListener("resize", aggiorna);
  window.visualViewport?.addEventListener("scroll", aggiorna);
  window.addEventListener("resize", aggiorna);

  document.addEventListener("focusin", (event) => {
    const campo = event.target;
    if (!(campo instanceof HTMLElement) || !campo.matches("input, select, textarea")) return;
    if (campo.type === "checkbox" || campo.type === "radio") return;
    if (campo.dataset.tastieraQuantita === "collegato") return;
    window.setTimeout(() => {
      campo.scrollIntoView({ block: "center", inline: "nearest" });
    }, 280);
  });
}
