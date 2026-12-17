import {
  api,
  dimenticaTerminale,
  leggiTerminale,
  refreshCorrente,
} from "../api/client.js";
import { $ } from "../core/dom.js";
import { montaTastieraQwerty } from "../core/qwerty.js";

const PER_PAGINA = 12;
const SIMBOLI = ["@", ".", "-", "_", "!", "?"];

let operatori = [];
let pagina = 0;
let pin = "";
let operatoreScelto = null;
let password = "";
let maiuscolo = true;
let invioPin = false;
let onOperatore = () => {};
let onChiusa = () => {};

function nomeOperatore(operatore) {
  return [operatore.nome, operatore.cognome].filter(Boolean).join(" ");
}

function disegnaOperatori() {
  const griglia = $("operatori-griglia");
  const pagine = Math.max(1, Math.ceil(operatori.length / PER_PAGINA));
  pagina = Math.min(pagina, pagine - 1);
  const inizio = pagina * PER_PAGINA;
  const visibili = operatori.slice(inizio, inizio + PER_PAGINA);
  griglia.replaceChildren();
  if (!visibili.length) {
    const vuoto = document.createElement("p");
    vuoto.className = "postazione-vuoto";
    vuoto.textContent = "Nessun operatore con PIN. Impostalo da ufficio, nella scheda dipendente.";
    griglia.appendChild(vuoto);
  }
  visibili.forEach((operatore) => {
    const pulsante = document.createElement("button");
    pulsante.type = "button";
    pulsante.className = "postazione-operatore";
    pulsante.textContent = nomeOperatore(operatore);
    pulsante.addEventListener("click", () => apriPin(operatore));
    griglia.appendChild(pulsante);
  });
  $("btn-operatori-indietro").disabled = pagina === 0;
  $("btn-operatori-avanti").disabled = pagina >= pagine - 1;
}

function aggiornaPin() {
  const accesi = pin.length;
  $("pin-pallini").textContent = `${"●".repeat(accesi)}${"○".repeat(4 - accesi)}`;
}

function apriPin(operatore) {
  operatoreScelto = operatore;
  pin = "";
  invioPin = false;
  aggiornaPin();
  $("pin-nome").textContent = nomeOperatore(operatore);
  $("pin-errore").textContent = "";
  $("pin-dialog").showModal();
}

function chiudiPin() {
  pin = "";
  operatoreScelto = null;
  $("pin-dialog").close();
}

async function inviaPin() {
  if (invioPin || !operatoreScelto || pin.length !== 4) return;
  invioPin = true;
  $("pin-errore").textContent = "";
  try {
    const data = await api("/api/v1/postazione/sblocca", {
      method: "POST",
      body: JSON.stringify({ dipendente_id: operatoreScelto.id, pin }),
    });
    $("pin-dialog").close();
    onOperatore(data);
  } catch (error) {
    pin = "";
    aggiornaPin();
    $("pin-errore").textContent = error.message;
  } finally {
    invioPin = false;
  }
}

function onPin(event) {
  const tasto = event.target.closest("button");
  if (!tasto) return;
  if (tasto.dataset.cifra !== undefined) {
    if (pin.length >= 4) return;
    pin += tasto.dataset.cifra;
    aggiornaPin();
    if (pin.length === 4) inviaPin();
    return;
  }
  if (tasto.dataset.azione === "cancella") {
    pin = pin.slice(0, -1);
    aggiornaPin();
  } else if (tasto.dataset.azione === "annulla") {
    chiudiPin();
  }
}

function aggiornaPassword() {
  $("disconnetti-display").textContent = password ? "●".repeat(password.length) : "Password amministratore";
}

function aggiungiPassword(carattere) {
  if (password.length >= 128) return;
  password += carattere;
  aggiornaPassword();
}

function montaPassword() {
  const contenitore = $("disconnetti-tastiera");
  montaTastieraQwerty(contenitore, {
    classeTasto: "postazione-tasto",
    onLettera: (lettera) => aggiungiPassword(maiuscolo ? lettera : lettera.toLowerCase()),
    tastiExtra: [
      {
        testo: maiuscolo ? "MAIUSC" : "minusc",
        ariaLabel: maiuscolo ? "Lettere maiuscole" : "Lettere minuscole",
        onClick: () => {
          maiuscolo = !maiuscolo;
          montaPassword();
        },
      },
      {
        testo: "CANC",
        ariaLabel: "Cancella carattere",
        onClick: () => {
          password = password.slice(0, -1);
          aggiornaPassword();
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
    tasto.className = "postazione-tasto";
    tasto.textContent = cifra;
    tasto.addEventListener("click", () => aggiungiPassword(cifra));
    cifre.appendChild(tasto);
  });
  const simboli = document.createElement("div");
  simboli.className = "qwerty-riga";
  simboli.dataset.riga = "extra";
  SIMBOLI.forEach((simbolo) => {
    const tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "postazione-tasto";
    tasto.textContent = simbolo;
    tasto.addEventListener("click", () => aggiungiPassword(simbolo));
    simboli.appendChild(tasto);
  });
  contenitore.append(cifre, simboli);
}

function apriDisconnetti() {
  password = "";
  maiuscolo = true;
  $("disconnetti-errore").textContent = "";
  aggiornaPassword();
  montaPassword();
  $("disconnetti-dialog").showModal();
}

async function confermaDisconnetti() {
  $("disconnetti-errore").textContent = "";
  const refresh = leggiTerminale() || refreshCorrente();
  if (!refresh || !password) {
    $("disconnetti-errore").textContent = "Inserisci la password dell'amministratore.";
    return;
  }
  try {
    await api("/api/v1/postazione/disconnetti", {
      method: "POST",
      body: JSON.stringify({ password, refresh_token: refresh }),
    });
    $("disconnetti-dialog").close();
    password = "";
    dimenticaTerminale();
    onChiusa();
  } catch (error) {
    $("disconnetti-errore").textContent = error.message;
  }
}

export function initPostazione(callback) {
  onOperatore = callback.onOperatore;
  onChiusa = callback.onChiusa;
  $("btn-operatori-indietro").addEventListener("click", () => {
    pagina -= 1;
    disegnaOperatori();
  });
  $("btn-operatori-avanti").addEventListener("click", () => {
    pagina += 1;
    disegnaOperatori();
  });
  $("btn-disconnetti-postazione").addEventListener("click", apriDisconnetti);
  $("pin-tastiera").addEventListener("click", onPin);
  $("btn-disconnetti-annulla").addEventListener("click", () => $("disconnetti-dialog").close());
  $("btn-disconnetti-conferma").addEventListener("click", confermaDisconnetti);
  $("pin-dialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiPin();
  });
  $("disconnetti-dialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    $("disconnetti-dialog").close();
  });
}

export async function mostraOperatori() {
  $("view-login").style.display = "none";
  $("view-app").style.display = "none";
  $("view-operatori").style.display = "flex";
  $("operatori-errore").textContent = "";
  try {
    operatori = await api("/api/v1/postazione/operatori");
  } catch (error) {
    operatori = [];
    $("operatori-errore").textContent = error.message;
  }
  pagina = 0;
  disegnaOperatori();
}
