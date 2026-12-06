/** Anagrafica paesi: griglia touch e tastiera virtuale per nome e codice. */

import { api } from "../api/client.js";
import { $ } from "../core/dom.js";

const PER_PAGINA = 12;
const LETTERE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const SEMI = [
  { nome: "Italia", codice: "IT" },
  { nome: "Germania", codice: "DE" },
  { nome: "Francia", codice: "FR" },
];

let elenco = [];
let pagina = 0;
let selezionatoId = null;
let modificaId = null;
let eliminazione = false;
let campo = "nome";
let nome = "";
let codice = "";

function paeseSelezionato() {
  return elenco.find((paese) => paese.id === selezionatoId) || null;
}

function disegnaElenco() {
  const griglia = $("paesi-griglia");
  griglia.replaceChildren();
  const pagine = Math.max(1, Math.ceil(elenco.length / PER_PAGINA) || 1);
  if (pagina > pagine - 1) pagina = Math.max(0, pagine - 1);
  const visibili = elenco.slice(pagina * PER_PAGINA, (pagina + 1) * PER_PAGINA);
  if (!visibili.length) {
    const vuoto = document.createElement("p");
    vuoto.className = "paesi-vuoto";
    vuoto.textContent = "Nessun paese configurato";
    griglia.appendChild(vuoto);
  }
  visibili.forEach((paese) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-voce";
    tasto.textContent = `${paese.nome} · ${paese.codice}`;
    tasto.setAttribute("aria-pressed", String(selezionatoId === paese.id));
    tasto.addEventListener("click", () => {
      selezionatoId = selezionatoId === paese.id ? null : paese.id;
      disegnaElenco();
    });
    griglia.appendChild(tasto);
  });
  $("btn-paesi-indietro").disabled = pagina <= 0;
  $("btn-paesi-avanti").disabled = pagina >= pagine - 1;
  const scelto = Boolean(paeseSelezionato());
  $("btn-modifica-paese").disabled = !scelto;
  $("btn-elimina-paese").disabled = !scelto;
}

export async function loadPaesi() {
  try {
    elenco = await api("/api/v1/paesi");
    $("paesi-errore").textContent = "";
  } catch (error) {
    elenco = [];
    $("paesi-errore").textContent = error.message;
  }
  if (!paeseSelezionato()) selezionatoId = null;
  disegnaElenco();
}

function disegnaCampi() {
  const nomeBtn = $("paesi-campo-nome");
  const codiceBtn = $("paesi-campo-codice");
  nomeBtn.textContent = nome || "Nome";
  codiceBtn.textContent = codice || "Codice";
  nomeBtn.dataset.vuoto = String(!nome);
  codiceBtn.dataset.vuoto = String(!codice);
  nomeBtn.setAttribute("aria-pressed", String(campo === "nome"));
  codiceBtn.setAttribute("aria-pressed", String(campo === "codice"));
}

function disegnaScorciatoie() {
  const contenitore = $("paesi-scorciatoie");
  contenitore.replaceChildren();
  if (eliminazione || modificaId) return;
  const presenti = new Set(elenco.map((paese) => paese.codice));
  SEMI.filter((seme) => !presenti.has(seme.codice)).forEach((seme) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-scorciatoia";
    tasto.textContent = `${seme.nome} · ${seme.codice}`;
    tasto.addEventListener("click", () => {
      nome = seme.nome;
      codice = seme.codice;
      campo = "nome";
      $("paesi-form-errore").textContent = "";
      disegnaCampi();
    });
    contenitore.appendChild(tasto);
  });
}

function aggiungiCarattere(carattere) {
  if (campo === "codice") {
    if (!/^[A-Z]$/.test(carattere) || codice.length >= 2) return;
    codice += carattere;
  } else if (nome.length < 80) {
    nome += carattere;
  }
  $("paesi-form-errore").textContent = "";
  disegnaCampi();
}

function cancellaCarattere() {
  if (campo === "codice") codice = codice.slice(0, -1);
  else nome = nome.slice(0, -1);
  disegnaCampi();
}

function apriDialog({ titolo, testo, elimina }) {
  eliminazione = elimina;
  campo = "nome";
  $("paesi-dialog-titolo").textContent = titolo;
  $("paesi-dialog-testo").hidden = !testo;
  $("paesi-dialog-testo").textContent = testo || "";
  $("paesi-campi").hidden = elimina;
  $("paesi-tastiera").hidden = elimina;
  $("btn-salva-paese").hidden = elimina;
  $("btn-conferma-elimina-paese").hidden = !elimina;
  $("paesi-form-errore").textContent = "";
  disegnaCampi();
  disegnaScorciatoie();
  $("paesi-dialog").showModal();
}

function chiudiDialog() {
  const dialog = $("paesi-dialog");
  if (dialog.open) dialog.close();
  eliminazione = false;
  modificaId = null;
}

function apriNuovo() {
  modificaId = null;
  nome = "";
  codice = "";
  apriDialog({ titolo: "Nuovo paese", elimina: false });
}

function apriModifica() {
  const paese = paeseSelezionato();
  if (!paese) return;
  modificaId = paese.id;
  nome = paese.nome;
  codice = paese.codice;
  apriDialog({ titolo: "Modifica paese", elimina: false });
}

function apriElimina() {
  const paese = paeseSelezionato();
  if (!paese) return;
  modificaId = paese.id;
  nome = paese.nome;
  codice = paese.codice;
  apriDialog({
    titolo: "Elimina paese",
    testo: `Eliminare ${paese.nome} · ${paese.codice}? I lotti già registrati restano invariati.`,
    elimina: true,
  });
}

async function salvaPaese() {
  const nomePulito = nome.trim().replace(/\s+/g, " ");
  const codicePulito = codice.trim().toUpperCase();
  if (!nomePulito) {
    $("paesi-form-errore").textContent = "Inserisci il nome del paese.";
    campo = "nome";
    disegnaCampi();
    return;
  }
  if (!/^[A-Z]{2}$/.test(codicePulito)) {
    $("paesi-form-errore").textContent = "Il codice deve essere di due lettere.";
    campo = "codice";
    disegnaCampi();
    return;
  }
  const payload = { nome: nomePulito, codice: codicePulito };
  try {
    if (modificaId) {
      await api(`/api/v1/paesi/${modificaId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
    } else {
      await api("/api/v1/paesi", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    chiudiDialog();
    await loadPaesi();
  } catch (error) {
    $("paesi-form-errore").textContent = error.message;
  }
}

async function confermaElimina() {
  if (!modificaId) return;
  try {
    await api(`/api/v1/paesi/${modificaId}`, { method: "DELETE" });
    selezionatoId = null;
    chiudiDialog();
    await loadPaesi();
  } catch (error) {
    $("paesi-form-errore").textContent = error.message;
  }
}

function costruisciTastiera() {
  const tastiera = $("paesi-tastiera");
  LETTERE.forEach((lettera) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-tasto";
    tasto.textContent = lettera;
    tasto.addEventListener("click", () => aggiungiCarattere(lettera));
    tastiera.appendChild(tasto);
  });
  [
    { testo: "SPAZIO", inserisce: " " },
    { testo: "-", inserisce: "-" },
    { testo: "'", inserisce: "'" },
    { testo: "CANC", cancella: true },
  ].forEach((voce) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "paesi-tasto paesi-tasto-largo";
    tasto.textContent = voce.testo;
    tasto.addEventListener("click", () => {
      if (voce.cancella) cancellaCarattere();
      else if (campo === "nome") aggiungiCarattere(voce.inserisce);
    });
    tastiera.appendChild(tasto);
  });
}

export function initPaesi() {
  costruisciTastiera();
  $("btn-nuovo-paese").addEventListener("click", apriNuovo);
  $("btn-modifica-paese").addEventListener("click", apriModifica);
  $("btn-elimina-paese").addEventListener("click", apriElimina);
  $("btn-paesi-indietro").addEventListener("click", () => {
    pagina = Math.max(0, pagina - 1);
    disegnaElenco();
  });
  $("btn-paesi-avanti").addEventListener("click", () => {
    pagina += 1;
    disegnaElenco();
  });
  $("paesi-campo-nome").addEventListener("click", () => {
    campo = "nome";
    disegnaCampi();
  });
  $("paesi-campo-codice").addEventListener("click", () => {
    campo = "codice";
    disegnaCampi();
  });
  $("btn-salva-paese").addEventListener("click", salvaPaese);
  $("btn-conferma-elimina-paese").addEventListener("click", confermaElimina);
  $("btn-annulla-paese").addEventListener("click", chiudiDialog);
  $("paesi-dialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiDialog();
  });
}
