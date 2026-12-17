/** Anagrafica categorie di carcassa: tabella da ufficio, come i dipendenti. */

import { api } from "../api/client.js";
import { $, esc } from "../core/dom.js";

const CATALOGO = [
  { codice: "V", etichetta: "Vitello (fino a 8 mesi)" },
  { codice: "Z", etichetta: "Vitellone (da 8 a 12 mesi)" },
  { codice: "A", etichetta: "Maschio non castrato (12-24 mesi)" },
  { codice: "B", etichetta: "Maschio non castrato (da 24 mesi)" },
  { codice: "C", etichetta: "Maschio castrato (da 12 mesi)" },
  { codice: "D", etichetta: "Femmina che ha già figliato" },
  { codice: "E", etichetta: "Altra femmina (da 12 mesi)" },
];

let elenco = [];

function vocePerId(id) {
  return elenco.find((voce) => Number(voce.id) === Number(id)) || null;
}

function mancanti() {
  const presenti = new Set(elenco.map((voce) => voce.codice));
  return CATALOGO.filter((seme) => !presenti.has(seme.codice));
}

function aggiornaPulsanteNuova() {
  const pulsante = $("btn-nuova-carcassa");
  const libere = mancanti();
  pulsante.disabled = libere.length === 0;
  pulsante.title = libere.length
    ? ""
    : "Tutte le categorie ufficiali (V, Z, A–E) sono già presenti";
}

function disegnaElenco() {
  const tbody = $("carcassa-tbody");
  if (!elenco.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty">Nessuna categoria di carcassa</td></tr>';
    aggiornaPulsanteNuova();
    return;
  }
  tbody.innerHTML = elenco.map((voce) => `
    <tr>
      <td>${esc(voce.codice)}</td>
      <td>${esc(voce.etichetta)}</td>
      <td>${esc(voce.categoria_articolo ?? "")}</td>
      <td>${voce.attivo ? "Attiva" : "Disattivata"}</td>
      <td class="row-actions">
        <button class="btn ghost" type="button" data-action="edit-carcassa" data-id="${esc(voce.id)}">Modifica</button>
        <button class="btn ghost" type="button" data-action="toggle-carcassa" data-id="${esc(voce.id)}">${voce.attivo ? "Disattiva" : "Riattiva"}</button>
        <button class="btn danger" type="button" data-action="delete-carcassa" data-id="${esc(voce.id)}">Elimina</button>
      </td>
    </tr>`).join("");
  aggiornaPulsanteNuova();
}

export async function loadCategorieCarcassa() {
  try {
    elenco = await api("/api/v1/categorie-carcassa");
    $("carcassa-errore").textContent = "";
    disegnaElenco();
  } catch (error) {
    elenco = [];
    $("carcassa-tbody").innerHTML = `<tr><td colspan="5" class="empty">${esc(error.message)}</td></tr>`;
    $("carcassa-errore").textContent = error.message;
    aggiornaPulsanteNuova();
  }
}

function apriDialog() {
  const dialog = $("carcassa-dialog");
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
}

function chiudiDialog() {
  const dialog = $("carcassa-dialog");
  if (dialog.open) dialog.close();
}

function riempiCodici(selezionato = "") {
  const select = $("carcassa-codice");
  select.replaceChildren();
  mancanti().forEach((seme) => {
    const option = document.createElement("option");
    option.value = seme.codice;
    option.textContent = `${seme.codice} — ${seme.etichetta}`;
    option.dataset.etichetta = seme.etichetta;
    option.selected = seme.codice === selezionato;
    select.appendChild(option);
  });
}

function applicaEtichettaCatalogo() {
  const option = $("carcassa-codice").selectedOptions[0];
  if (!option) return;
  $("carcassa-etichetta").value = option.dataset.etichetta || "";
  $("carcassa-form-errore").textContent = "";
}

function apriNuova() {
  const libere = mancanti();
  if (!libere.length) return;
  $("carcassa-id").value = "";
  $("carcassa-form-title").textContent = "Nuova categoria";
  $("carcassa-codice-scelta").hidden = false;
  $("carcassa-codice-fisso").hidden = true;
  $("carcassa-attivo-label").hidden = true;
  riempiCodici(libere[0].codice);
  applicaEtichettaCatalogo();
  $("carcassa-form-errore").textContent = "";
  apriDialog();
}

function apriModifica(id) {
  const voce = vocePerId(id);
  if (!voce) return;
  $("carcassa-id").value = voce.id;
  $("carcassa-form-title").textContent = `Modifica categoria ${voce.codice}`;
  $("carcassa-codice-scelta").hidden = true;
  $("carcassa-codice-fisso").hidden = false;
  $("carcassa-codice-valore").value = voce.codice;
  $("carcassa-etichetta").value = voce.etichetta;
  $("carcassa-attivo-label").hidden = false;
  $("carcassa-attivo").checked = Boolean(voce.attivo);
  $("carcassa-form-errore").textContent = "";
  apriDialog();
}

async function salvaCategoria() {
  const etichetta = $("carcassa-etichetta").value.trim().replace(/\s+/g, " ");
  if (!etichetta) {
    $("carcassa-form-errore").textContent = "Inserisci l'etichetta.";
    return;
  }
  const id = $("carcassa-id").value;
  try {
    if (id) {
      await api(`/api/v1/categorie-carcassa/${id}`, {
        method: "PUT",
        body: JSON.stringify({ etichetta, attivo: $("carcassa-attivo").checked }),
      });
    } else {
      const codice = $("carcassa-codice").value;
      if (!codice) {
        $("carcassa-form-errore").textContent = "Scegli la categoria da ripristinare.";
        return;
      }
      await api("/api/v1/categorie-carcassa", {
        method: "POST",
        body: JSON.stringify({ codice, etichetta }),
      });
    }
    chiudiDialog();
    await loadCategorieCarcassa();
  } catch (error) {
    $("carcassa-form-errore").textContent = error.message;
  }
}

async function eliminaCategoria(id) {
  const voce = vocePerId(id);
  if (!voce) return;
  const testo = `Eliminare ${voce.codice} — ${voce.etichetta}? I lotti già registrati restano invariati.`;
  if (!confirm(testo)) return;
  $("carcassa-errore").textContent = "";
  try {
    await api(`/api/v1/categorie-carcassa/${voce.id}`, { method: "DELETE" });
    await loadCategorieCarcassa();
  } catch (error) {
    $("carcassa-errore").textContent = error.message;
  }
}

async function cambiaAttivo(id) {
  const voce = vocePerId(id);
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

export function initCategorieCarcassa() {
  $("btn-nuova-carcassa").addEventListener("click", apriNuova);
  $("btn-salva-carcassa").addEventListener("click", salvaCategoria);
  $("btn-annulla-carcassa").addEventListener("click", chiudiDialog);
  $("carcassa-codice").addEventListener("change", applicaEtichettaCatalogo);
  $("carcassa-dialog").addEventListener("click", (event) => {
    if (event.target === $("carcassa-dialog")) chiudiDialog();
  });
  $("carcassa-tbody").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const id = Number(button.dataset.id);
    if (button.dataset.action === "edit-carcassa") apriModifica(id);
    if (button.dataset.action === "toggle-carcassa") cambiaAttivo(id);
    if (button.dataset.action === "delete-carcassa") eliminaCategoria(id);
  });
}
