/** Anagrafica categorie di carcassa: griglia touch, etichetta e flag attivo. */

import { api } from "../api/client.js";
import { $ } from "../core/dom.js";
import { alCambioTastiera, montaTastieraQwerty } from "../core/qwerty.js?v=20261207-2";

const PER_PAGINA = 12;
const CATALOGO = [
  { codice: "V", etichetta: "Vitello (fino a 8 mesi)" },
  { codice: "Z", etichetta: "Vitellone (da 8 a 12 mesi)" },
  { codice: "A", etichetta: "Bovino adulto" },
  { codice: "B", etichetta: "Bovino adulto" },
  { codice: "C", etichetta: "Bovino adulto" },
  { codice: "D", etichetta: "Bovino adulto" },
  { codice: "E", etichetta: "Bovino adulto" },
];

let elenco = [];
let pagina = 0;
let selezionatoId = null;
let modificaId = null;
let eliminazione = false;
let codice = "";
let etichetta = "";

function selezionata() {
  return elenco.find((voce) => voce.id === selezionatoId) || null;
}

function disegnaElenco() {
  const griglia = $("carcassa-griglia");
  griglia.replaceChildren();
  const pagine = Math.max(1, Math.ceil(elenco.length / PER_PAGINA) || 1);
  if (pagina > pagine - 1) pagina = Math.max(0, pagine - 1);
  const visibili = elenco.slice(pagina * PER_PAGINA, (pagina + 1) * PER_PAGINA);
  if (!visibili.length) {
    const vuoto = document.createElement("p");
    vuoto.className = "paesi-vuoto";
    vuoto.textContent = "Nessuna categoria di carcassa configurata";
    griglia.appendChild(vuoto);
  }
  visibili.forEach((voce) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-voce carcassa-voce";
    if (!voce.attivo) tasto.classList.add("spenta");
    tasto.setAttribute("aria-pressed", String(selezionatoId === voce.id));
    const titolo = document.createElement("span");
    titolo.textContent = `${voce.codice} — ${voce.etichetta}`;
    const stato = document.createElement("span");
    stato.className = "carcassa-stato";
    stato.textContent = voce.attivo ? "Attiva" : "Disattivata";
    tasto.append(titolo, stato);
    tasto.addEventListener("click", () => {
      selezionatoId = selezionatoId === voce.id ? null : voce.id;
      disegnaElenco();
    });
    griglia.appendChild(tasto);
  });
  $("btn-carcassa-indietro").disabled = pagina <= 0;
  $("btn-carcassa-avanti").disabled = pagina >= pagine - 1;
  const voce = selezionata();
  $("btn-modifica-carcassa").disabled = !voce;
  $("btn-elimina-carcassa").disabled = !voce;
  const attiva = $("btn-attiva-carcassa");
  attiva.disabled = !voce;
  attiva.textContent = voce && !voce.attivo ? "Attiva" : "Disattiva";
}

export async function loadCategorieCarcassa() {
  try {
    elenco = await api("/api/v1/categorie-carcassa");
    $("carcassa-errore").textContent = "";
  } catch (error) {
    elenco = [];
    $("carcassa-errore").textContent = error.message;
  }
  if (!selezionata()) selezionatoId = null;
  disegnaElenco();
}

function disegnaCampo() {
  const campo = $("carcassa-campo-etichetta");
  campo.textContent = etichetta || "Etichetta";
  campo.dataset.vuoto = String(!etichetta);
}

function disegnaScorciatoie() {
  const contenitore = $("carcassa-scorciatoie");
  contenitore.replaceChildren();
  if (eliminazione || modificaId) return;
  const presenti = new Set(elenco.map((voce) => voce.codice));
  CATALOGO.filter((seme) => !presenti.has(seme.codice)).forEach((seme) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-scorciatoia";
    tasto.textContent = `${seme.codice} — ${seme.etichetta}`;
    tasto.addEventListener("click", () => {
      codice = seme.codice;
      etichetta = seme.etichetta;
      $("carcassa-form-errore").textContent = "";
      $("carcassa-dialog-titolo").textContent = `Nuova categoria ${seme.codice}`;
      disegnaCampo();
    });
    contenitore.appendChild(tasto);
  });
}

function aggiungiCarattere(carattere) {
  if (etichetta.length >= 80) return;
  etichetta += carattere;
  $("carcassa-form-errore").textContent = "";
  disegnaCampo();
}

function apriDialog({ titolo, testo, elimina }) {
  eliminazione = elimina;
  $("carcassa-dialog-titolo").textContent = titolo;
  $("carcassa-dialog-testo").hidden = !testo;
  $("carcassa-dialog-testo").textContent = testo || "";
  $("carcassa-campi").hidden = elimina;
  $("carcassa-tastiera").hidden = elimina;
  $("btn-salva-carcassa").hidden = elimina;
  $("btn-conferma-elimina-carcassa").hidden = !elimina;
  $("carcassa-form-errore").textContent = "";
  disegnaCampo();
  disegnaScorciatoie();
  $("carcassa-dialog").showModal();
}

function chiudiDialog() {
  const dialog = $("carcassa-dialog");
  if (dialog.open) dialog.close();
  eliminazione = false;
  modificaId = null;
  codice = "";
}

function apriNuova() {
  modificaId = null;
  codice = "";
  etichetta = "";
  apriDialog({ titolo: "Nuova categoria", elimina: false });
}

function apriModifica() {
  const voce = selezionata();
  if (!voce) return;
  modificaId = voce.id;
  codice = voce.codice;
  etichetta = voce.etichetta;
  apriDialog({ titolo: `Modifica ${voce.codice}`, elimina: false });
}

function apriElimina() {
  const voce = selezionata();
  if (!voce) return;
  modificaId = voce.id;
  codice = voce.codice;
  etichetta = voce.etichetta;
  apriDialog({
    titolo: "Elimina categoria",
    testo: `Eliminare ${voce.codice} — ${voce.etichetta}? I lotti già registrati restano invariati.`,
    elimina: true,
  });
}

async function salvaCategoria() {
  const etichettaPulita = etichetta.trim().replace(/\s+/g, " ");
  if (!etichettaPulita) {
    $("carcassa-form-errore").textContent = "Inserisci l'etichetta.";
    return;
  }
  try {
    if (modificaId) {
      await api(`/api/v1/categorie-carcassa/${modificaId}`, {
        method: "PUT",
        body: JSON.stringify({ etichetta: etichettaPulita }),
      });
    } else {
      if (!codice) {
        $("carcassa-form-errore").textContent = "Scegli la categoria da ripristinare.";
        return;
      }
      await api("/api/v1/categorie-carcassa", {
        method: "POST",
        body: JSON.stringify({ codice, etichetta: etichettaPulita }),
      });
    }
    chiudiDialog();
    await loadCategorieCarcassa();
  } catch (error) {
    $("carcassa-form-errore").textContent = error.message;
  }
}

async function confermaElimina() {
  if (!modificaId) return;
  try {
    await api(`/api/v1/categorie-carcassa/${modificaId}`, { method: "DELETE" });
    selezionatoId = null;
    chiudiDialog();
    await loadCategorieCarcassa();
  } catch (error) {
    $("carcassa-form-errore").textContent = error.message;
  }
}

async function cambiaAttivo() {
  const voce = selezionata();
  if (!voce) return;
  $("carcassa-errore").textContent = "";
  try {
    await api(`/api/v1/categorie-carcassa/${voce.id}`, {
      method: "PUT",
      body: JSON.stringify({ attivo: !voce.attivo }),
    });
    await loadCategorieCarcassa();
  } catch (error) {
    $("carcassa-errore").textContent = error.message;
  }
}

function costruisciTastiera() {
  const contenitore = $("carcassa-tastiera");
  montaTastieraQwerty(contenitore, {
    classeTasto: "paesi-tasto",
    onLettera: (lettera) => aggiungiCarattere(lettera),
    tastiExtra: [
      {
        testo: "SPAZIO",
        classe: "qwerty-spazio",
        onClick: () => aggiungiCarattere(" "),
      },
      { testo: "-", onClick: () => aggiungiCarattere("-") },
      { testo: "'", onClick: () => aggiungiCarattere("'") },
      { testo: "(", onClick: () => aggiungiCarattere("(") },
      { testo: ")", onClick: () => aggiungiCarattere(")") },
      {
        testo: "CANC",
        classe: "qwerty-canc",
        ariaLabel: "Cancella carattere",
        onClick: () => {
          etichetta = etichetta.slice(0, -1);
          disegnaCampo();
        },
      },
    ],
  });
  const cifre = document.createElement("div");
  cifre.className = "qwerty-riga";
  cifre.dataset.riga = "extra";
  "0123456789".split("").forEach((cifra) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-tasto";
    tasto.textContent = cifra;
    tasto.addEventListener("click", () => aggiungiCarattere(cifra));
    cifre.appendChild(tasto);
  });
  contenitore.appendChild(cifre);
}

export function initCategorieCarcassa() {
  costruisciTastiera();
  alCambioTastiera(costruisciTastiera);
  $("btn-nuova-carcassa").addEventListener("click", apriNuova);
  $("btn-modifica-carcassa").addEventListener("click", apriModifica);
  $("btn-elimina-carcassa").addEventListener("click", apriElimina);
  $("btn-attiva-carcassa").addEventListener("click", cambiaAttivo);
  $("btn-carcassa-indietro").addEventListener("click", () => {
    pagina = Math.max(0, pagina - 1);
    disegnaElenco();
  });
  $("btn-carcassa-avanti").addEventListener("click", () => {
    pagina += 1;
    disegnaElenco();
  });
  $("btn-salva-carcassa").addEventListener("click", salvaCategoria);
  $("btn-conferma-elimina-carcassa").addEventListener("click", confermaElimina);
  $("btn-annulla-carcassa").addEventListener("click", chiudiDialog);
  $("carcassa-dialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiDialog();
  });
}
