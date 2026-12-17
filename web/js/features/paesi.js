/** Anagrafica paesi: tabella da ufficio, come i dipendenti. */

import { api } from "../api/client.js";
import { $, esc } from "../core/dom.js";

let elenco = [];

function paesePerId(id) {
  return elenco.find((paese) => Number(paese.id) === Number(id)) || null;
}

function disegnaElenco() {
  const tbody = $("paesi-tbody");
  if (!elenco.length) {
    tbody.innerHTML = '<tr><td colspan="3" class="empty">Nessun paese configurato</td></tr>';
    return;
  }
  tbody.innerHTML = elenco.map((paese) => `
    <tr>
      <td>${esc(paese.nome)}</td>
      <td>${esc(paese.codice)}</td>
      <td class="row-actions">
        <button class="btn ghost" type="button" data-action="edit-paese" data-id="${esc(paese.id)}">Modifica</button>
        <button class="btn danger" type="button" data-action="delete-paese" data-id="${esc(paese.id)}">Elimina</button>
      </td>
    </tr>`).join("");
}

export async function loadPaesi() {
  try {
    elenco = await api("/api/v1/paesi");
    $("paesi-errore").textContent = "";
    disegnaElenco();
  } catch (error) {
    elenco = [];
    $("paesi-tbody").innerHTML = `<tr><td colspan="3" class="empty">${esc(error.message)}</td></tr>`;
    $("paesi-errore").textContent = error.message;
  }
}

function apriDialog() {
  const dialog = $("paesi-dialog");
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
}

function chiudiDialog() {
  const dialog = $("paesi-dialog");
  if (dialog.open) dialog.close();
}

function apriNuovo() {
  $("paesi-id").value = "";
  $("paesi-nome").value = "";
  $("paesi-codice").value = "";
  $("paesi-form-title").textContent = "Nuovo paese";
  $("paesi-form-errore").textContent = "";
  apriDialog();
}

function apriModifica(id) {
  const paese = paesePerId(id);
  if (!paese) return;
  $("paesi-id").value = paese.id;
  $("paesi-nome").value = paese.nome;
  $("paesi-codice").value = paese.codice;
  $("paesi-form-title").textContent = `Modifica paese #${paese.id}`;
  $("paesi-form-errore").textContent = "";
  apriDialog();
}

async function salvaPaese() {
  const nome = $("paesi-nome").value.trim().replace(/\s+/g, " ");
  const codice = $("paesi-codice").value.trim().toUpperCase();
  if (!nome) {
    $("paesi-form-errore").textContent = "Inserisci il nome del paese.";
    return;
  }
  if (!/^[A-Z]{2}$/.test(codice)) {
    $("paesi-form-errore").textContent = "Il codice deve essere di due lettere.";
    return;
  }
  const id = $("paesi-id").value;
  const payload = { nome, codice };
  try {
    if (id) {
      await api(`/api/v1/paesi/${id}`, {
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

async function eliminaPaese(id) {
  const paese = paesePerId(id);
  if (!paese) return;
  const testo = `Eliminare ${paese.nome} · ${paese.codice}? I lotti già registrati restano invariati.`;
  if (!confirm(testo)) return;
  $("paesi-errore").textContent = "";
  try {
    await api(`/api/v1/paesi/${paese.id}`, { method: "DELETE" });
    await loadPaesi();
  } catch (error) {
    $("paesi-errore").textContent = error.message;
  }
}

export function initPaesi() {
  $("btn-nuovo-paese").addEventListener("click", apriNuovo);
  $("btn-salva-paese").addEventListener("click", salvaPaese);
  $("btn-annulla-paese").addEventListener("click", chiudiDialog);
  $("paesi-dialog").addEventListener("click", (event) => {
    if (event.target === $("paesi-dialog")) chiudiDialog();
  });
  $("paesi-tbody").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const id = Number(button.dataset.id);
    if (button.dataset.action === "edit-paese") apriModifica(id);
    if (button.dataset.action === "delete-paese") eliminaPaese(id);
  });
}
