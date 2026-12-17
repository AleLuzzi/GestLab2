import { api } from "../api/client.js";
import { $, esc } from "../core/dom.js";

let articoliCache = [];
let soggettiCache = [];

async function renderTable(tbodyId, endpoint, columns, emptyLabel, colSpan) {
  const tbody = $(tbodyId);
  try {
    const list = await api(endpoint);
    tbody.innerHTML = list.length
      ? list.map((item) => `<tr>${columns(item)}</tr>`).join("")
      : `<tr><td colspan="${colSpan}" class="empty">${emptyLabel}</td></tr>`;
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="${colSpan}" class="empty">${esc(error.message)}</td></tr>`;
  }
}

async function loadOptions(selectId, endpoint, labelKey, emptyLabel, missingLabel, errorLabel, selectedId = "") {
  const select = $(selectId);
  if (!select) return;

  try {
    const list = await api(endpoint);
    select.innerHTML = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = list.length ? emptyLabel : missingLabel;
    select.appendChild(placeholder);

    list.forEach((item) => {
      const option = document.createElement("option");
      option.value = String(item.id);
      option.textContent = item[labelKey];
      option.selected = String(selectedId) === String(item.id);
      select.appendChild(option);
    });
    if (selectedId === "") select.value = "";
  } catch (_) {
    select.innerHTML = `<option value="">${errorLabel}</option>`;
  }
}

async function saveResource({ id, endpoint, payload, formId, errorId, reload, onSuccess }) {
  $(errorId).textContent = "";
  try {
    await api(id ? `${endpoint}/${id}` : endpoint, {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(payload),
    });
    if (onSuccess) onSuccess();
    else $(formId).style.display = "none";
    await reload();
  } catch (error) {
    $(errorId).textContent = error.message;
  }
}

async function deleteResource(endpoint, id, label, reload) {
  if (!confirm(`Eliminare ${label} #${id}?`)) return;
  try {
    await api(`${endpoint}/${id}`, { method: "DELETE" });
    await reload();
  } catch (error) {
    alert(error.message);
  }
}

export const loadDipendenti = () => renderTable("dip-tbody", "/api/v1/dipendenti", (item) => `
  <td>${esc(item.id)}</td><td>${esc(item.nome)}</td><td>${esc(item.cognome ?? "")}</td>
  <td>${esc(item.email)}</td><td>${esc(item.reparto_nome ?? "")}</td><td class="row-actions">
    <button class="btn ghost" data-action="edit-dip" data-id="${esc(item.id)}">Modifica</button>
    <button class="btn danger" data-action="delete-dip" data-id="${esc(item.id)}">Elimina</button>
  </td>`, "Nessun dipendente", 6);

function renderArticoli() {
  const tbody = $("articoli-tbody");
  const search = ($("articoli-search")?.value ?? "").trim().toLocaleLowerCase("it");
  const articoli = articoliCache.filter((articolo) => {
    if (!search) return true;
    return [articolo.id, articolo.codice, articolo.nome, articolo.categoria, articolo.ean, articolo.unita_misura]
      .some((value) => String(value ?? "").toLocaleLowerCase("it").includes(search));
  });
  if (!articoli.length) {
    const messaggio = articoliCache.length
      ? "Nessun articolo corrisponde al filtro"
      : "Nessun articolo. Aggiungine uno per iniziare.";
    tbody.innerHTML = `<tr><td colspan="10" class="empty">${messaggio}</td></tr>`;
    return;
  }
  tbody.innerHTML = articoli.map((articolo) => `
    <tr>
      <td>${esc(articolo.id)}</td>
      <td>${esc(articolo.codice ?? "")}</td>
      <td>${esc(articolo.nome)}</td>
      <td>${esc(articolo.categoria ?? "")}</td>
      <td>${esc(articolo.unita_misura)}</td>
      <td>${esc(articolo.ean ?? "")}</td>
      <td>${esc(articolo.prezzo_unitario ?? "")}</td>
      <td>${articolo.attivo ? "Attivo" : "Disattivato"}</td>
      <td>${articolo.utilizzabile_come_input ? "Sì" : "No"}</td>
      <td class="row-actions">
        <button class="btn ghost" data-action="edit-articolo" data-id="${esc(articolo.id)}">Modifica</button>
        ${articolo.attivo
          ? `<button class="btn danger" data-action="deactivate-articolo" data-id="${esc(articolo.id)}">Disattiva</button>`
          : `<button class="btn ghost" data-action="activate-articolo" data-id="${esc(articolo.id)}">Riattiva</button>`}
      </td>
    </tr>`).join("");
}

export const loadArticoli = async () => {
  const tbody = $("articoli-tbody");
  try {
    articoliCache = await api("/api/v1/articoli");
    renderArticoli();
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="10" class="empty">${esc(error.message)}</td></tr>`;
  }
};

export const loadCategorie = () => renderTable("merc-tbody", "/api/v1/categorie", (item) => `
  <td>${esc(item.id)}</td><td>${esc(item.nome)}</td><td class="row-actions">
    <button class="btn ghost" data-action="edit-categoria" data-id="${esc(item.id)}">Modifica</button>
    <button class="btn danger" data-action="delete-categoria" data-id="${esc(item.id)}">Elimina</button>
  </td>`, "Nessuna categoria", 3);

export const loadReparti = () => renderTable("reparti-tbody", "/api/v1/reparti", (item) => `
  <td>${esc(item.id)}</td><td>${esc(item.reparto)}</td><td>${esc(item.flag1_dip ? "Sì" : "No")}</td>
  <td>${esc(item.flag2_prod ? "Sì" : "No")}</td><td class="row-actions">
    <button class="btn ghost" data-action="edit-reparto" data-id="${esc(item.id)}">Modifica</button>
    <button class="btn danger" data-action="delete-reparto" data-id="${esc(item.id)}">Elimina</button>
  </td>`, "Nessun reparto", 5);

function renderSoggetti() {
  const search = $("anagrafiche-search").value.trim().toLocaleLowerCase("it");
  const ruolo = $("anagrafiche-ruolo").value;
  const stato = $("anagrafiche-stato").value;
  const filtered = soggettiCache.filter((item) => {
    const matchesText = [
      item.denominazione,
      item.codice_fiscale,
      item.partita_iva,
    ].some((value) => String(value ?? "").toLocaleLowerCase("it").includes(search));
    const matchesRole = !ruolo || item[`ruolo_${ruolo}`];
    const matchesStatus = !stato || item.attivo === (stato === "attivo");
    return matchesText && matchesRole && matchesStatus;
  });
  const tbody = $("fornitori-tbody");
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty">Nessuna anagrafica trovata</td></tr>';
    return;
  }
  tbody.innerHTML = filtered.map((item) => {
    const ruoli = [
      item.ruolo_cliente ? "Cliente" : "",
      item.ruolo_fornitore ? "Fornitore" : "",
    ].filter(Boolean).join(" · ");
    return `<tr>
      <td>${esc(item.id)}</td><td>${esc(item.denominazione)}</td><td>${esc(ruoli)}</td>
      <td>${esc(item.citta ?? "")}</td><td>${esc(item.partita_iva ?? "")}</td>
      <td>${item.attivo ? "Attiva" : "Disattivata"}</td><td class="row-actions">
        <button class="btn ghost" data-action="edit-fornitore" data-id="${esc(item.id)}">Modifica</button>
        ${item.attivo
          ? `<button class="btn danger" data-action="delete-fornitore" data-id="${esc(item.id)}">Disattiva</button>`
          : `<button class="btn ghost" data-action="activate-soggetto" data-id="${esc(item.id)}">Riattiva</button>`}
      </td></tr>`;
  }).join("");
}

export const loadFornitori = async () => {
  const tbody = $("fornitori-tbody");
  try {
    soggettiCache = await api("/api/v1/soggetti");
    renderSoggetti();
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty">${esc(error.message)}</td></tr>`;
  }
};

async function editDip(id) {
  try {
    const item = (await api("/api/v1/dipendenti")).find((row) => row.id === id);
    if (!item) return;
    $("dip-id").value = item.id;
    $("dip-nome").value = item.nome;
    $("dip-cognome").value = item.cognome ?? "";
    $("dip-email").value = item.email;
    $("dip-pin").value = "";
    $("dip-rimuovi-pin").checked = false;
    $("dip-rimuovi-pin-label").hidden = false;
    $("dip-pin-stato").textContent = item.ha_pin ? "PIN già impostato." : "Nessun PIN per il banco.";
    $("dip-form-title").textContent = `Modifica dipendente #${item.id}`;
    $("dip-error").textContent = "";
    await loadOptions("dip-reparto", "/api/v1/reparti", "reparto", "Seleziona reparto", "Nessun reparto disponibile", "Errore caricamento reparti", item.reparto ?? "");
    apriDialog("dip-dialog");
  } catch (error) { $("dip-error").textContent = error.message; }
}

function nuovaDip() {
  $("dip-id").value = "";
  $("dip-nome").value = "";
  $("dip-cognome").value = "";
  $("dip-email").value = "";
  $("dip-pin").value = "";
  $("dip-rimuovi-pin").checked = false;
  $("dip-rimuovi-pin-label").hidden = true;
  $("dip-pin-stato").textContent = "";
  $("dip-form-title").textContent = "Nuovo dipendente";
  $("dip-error").textContent = "";
  loadOptions("dip-reparto", "/api/v1/reparti", "reparto", "Seleziona reparto", "Nessun reparto disponibile", "Errore caricamento reparti")
    .then(() => { apriDialog("dip-dialog"); });
}

function salvaDip() {
  const id = $("dip-id").value;
  const reparto = $("dip-reparto").value;
  return saveResource({ id, endpoint: "/api/v1/dipendenti", formId: "dip-form", errorId: "dip-error", reload: loadDipendenti,
    onSuccess: () => chiudiDialog("dip-dialog"),
    payload: {
      nome: $("dip-nome").value,
      cognome: $("dip-cognome").value,
      email: $("dip-email").value,
      reparto: reparto === "" ? null : Number(reparto),
      pin: $("dip-rimuovi-pin").checked ? "" : $("dip-pin").value,
      rimuovi_pin: $("dip-rimuovi-pin").checked,
    } });
}

function caricaCategorieArticolo(categoriaId = "") {
  return loadOptions(
    "articoli-categoria",
    "/api/v1/categorie",
    "nome",
    "",
    "",
    "Errore caricamento categorie",
    categoriaId ?? "",
  );
}

async function editArticolo(id) {
  try {
    const item = articoliCache.find((row) => Number(row.id) === id);
    if (!item) return;
    $("articoli-id").value = item.id;
    $("articoli-nome").value = item.nome;
    $("articoli-codice").value = item.codice ?? "";
    $("articoli-ean").value = item.ean ?? "";
    $("articoli-prezzo").value = item.prezzo_unitario ?? "";
    $("articoli-unita").value = item.unita_misura;
    $("articoli-attivo").checked = item.attivo;
    $("articoli-utilizzabile-input").checked = item.utilizzabile_come_input;
    $("articoli-form-title").textContent = `Modifica articolo #${item.id}`;
    $("articoli-error").textContent = "";
    await caricaCategorieArticolo(item.categoria_id);
    apriDialog("articoli-dialog");
  } catch (error) { $("articoli-error").textContent = error.message; }
}

function nuovoArticolo() {
  $("articoli-id").value = "";
  $("articoli-nome").value = "";
  $("articoli-codice").value = "";
  $("articoli-ean").value = "";
  $("articoli-prezzo").value = "";
  $("articoli-unita").value = "kg";
  $("articoli-attivo").checked = true;
  $("articoli-utilizzabile-input").checked = true;
  $("articoli-form-title").textContent = "Nuovo articolo";
  $("articoli-error").textContent = "";
  caricaCategorieArticolo().then(() => { apriDialog("articoli-dialog"); });
}

function salvaArticolo() {
  const id = $("articoli-id").value;
  return saveResource({
    id,
    endpoint: "/api/v1/articoli",
    formId: "articoli-form",
    errorId: "articoli-error",
    reload: loadArticoli,
    onSuccess: () => chiudiDialog("articoli-dialog"),
    payload: {
      nome: $("articoli-nome").value.trim(),
      codice: $("articoli-codice").value.trim() || null,
      categoria_id: $("articoli-categoria").value === "" ? null : Number($("articoli-categoria").value),
      unita_misura: $("articoli-unita").value,
      ean: $("articoli-ean").value.trim() || null,
      prezzo_unitario: $("articoli-prezzo").value || null,
      attivo: $("articoli-attivo").checked,
      utilizzabile_come_input: $("articoli-utilizzabile-input").checked,
    },
  });
}

async function disattivaArticolo(id) {
  if (!confirm(`Disattivare l'articolo #${id}? Non sarà più selezionabile per nuovi ingressi.`)) return;
  try {
    await api(`/api/v1/articoli/${id}`, { method: "DELETE" });
    await loadArticoli();
  } catch (error) {
    alert(error.message);
  }
}

async function riattivaArticolo(id) {
  const item = articoliCache.find((row) => Number(row.id) === id);
  if (!item) return;
  try {
    await api(`/api/v1/articoli/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        nome: item.nome,
        codice: item.codice,
        categoria_id: item.categoria_id ?? null,
        unita_misura: item.unita_misura,
        ean: item.ean,
        prezzo_unitario: item.prezzo_unitario,
        attivo: true,
        utilizzabile_come_input: item.utilizzabile_come_input,
      }),
    });
    await loadArticoli();
  } catch (error) {
    alert(error.message);
  }
}

async function editCategoria(id) {
  try {
    const item = (await api("/api/v1/categorie")).find((row) => row.id === id);
    if (!item) return;
    $("merc-id").value = item.id;
    $("merc-nome").value = item.nome;
    $("merc-form-title").textContent = `Modifica categoria #${item.id}`;
    $("merc-error").textContent = "";
    $("merc-form").style.display = "block";
  } catch (error) { $("merc-error").textContent = error.message; }
}

function nuovaCategoria() {
  $("merc-id").value = "";
  $("merc-nome").value = "";
  $("merc-form-title").textContent = "Nuova categoria";
  $("merc-error").textContent = "";
  $("merc-form").style.display = "block";
}

function salvaCategoria() {
  const id = $("merc-id").value;
  return saveResource({ id, endpoint: "/api/v1/categorie", formId: "merc-form", errorId: "merc-error", reload: loadCategorie,
    payload: { nome: $("merc-nome").value } });
}

function nuovoReparto() {
  $("reparti-id").value = "";
  $("reparti-nome").value = "";
  $("reparti-flag1").checked = false;
  $("reparti-flag2").checked = false;
  $("reparti-form-title").textContent = "Nuovo reparto";
  $("reparti-error").textContent = "";
  $("reparti-form").style.display = "block";
}

async function editReparto(id) {
  try {
    const item = (await api("/api/v1/reparti")).find((row) => row.id === id);
    if (!item) return;
    $("reparti-id").value = item.id;
    $("reparti-nome").value = item.reparto;
    $("reparti-flag1").checked = Boolean(item.flag1_dip);
    $("reparti-flag2").checked = Boolean(item.flag2_prod);
    $("reparti-form-title").textContent = `Modifica reparto #${item.id}`;
    $("reparti-error").textContent = "";
    $("reparti-form").style.display = "block";
  } catch (error) { $("reparti-error").textContent = error.message; }
}

function salvaReparto() {
  const id = $("reparti-id").value;
  return saveResource({ id, endpoint: "/api/v1/reparti", formId: "reparti-form", errorId: "reparti-error", reload: loadReparti,
    payload: { reparto: $("reparti-nome").value, flag1_dip: $("reparti-flag1").checked ? 1 : 0, flag2_prod: $("reparti-flag2").checked ? 1 : 0 } });
}

function apriDialog(id) {
  const dialog = $(id);
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
}

function chiudiDialog(id) {
  const dialog = $(id);
  if (dialog.open) dialog.close();
}

function apriDialogFornitore() {
  apriDialog("fornitori-dialog");
}

function nuovoFornitore() {
  $("fornitori-id").value = "";
  $("fornitori-azienda").value = "";
  $("fornitori-tipo").value = "azienda";
  $("fornitori-nome").value = "";
  $("fornitori-cognome").value = "";
  $("fornitori-role-cliente").checked = false;
  $("fornitori-role-fornitore").checked = true;
  $("fornitori-partita-iva").value = "";
  $("fornitori-codice-fiscale").value = "";
  $("fornitori-indirizzo").value = "";
  $("fornitori-civico").value = "";
  $("fornitori-cap").value = "";
  $("fornitori-citta").value = "";
  $("fornitori-provincia").value = "";
  $("fornitori-paese").value = "Italia";
  $("fornitori-email").value = "";
  $("fornitori-telefono").value = "";
  $("fornitori-sdi").value = "";
  $("fornitori-pec").value = "";
  $("fornitori-flag1").checked = false;
  $("fornitori-flag2").checked = false;
  $("fornitori-attivo").checked = true;
  aggiornaCampiFornitore();
  $("fornitori-form-title").textContent = "Nuova anagrafica";
  $("fornitori-error").textContent = "";
  apriDialogFornitore();
}

async function editFornitore(id) {
  try {
    const item = (await api("/api/v1/soggetti")).find((row) => row.id === id);
    if (!item) return;
    $("fornitori-id").value = item.id;
    $("fornitori-azienda").value = item.denominazione;
    $("fornitori-tipo").value = item.tipo_soggetto;
    $("fornitori-nome").value = item.nome ?? "";
    $("fornitori-cognome").value = item.cognome ?? "";
    $("fornitori-role-cliente").checked = item.ruolo_cliente;
    $("fornitori-role-fornitore").checked = item.ruolo_fornitore;
    $("fornitori-partita-iva").value = item.partita_iva ?? "";
    $("fornitori-codice-fiscale").value = item.codice_fiscale ?? "";
    $("fornitori-indirizzo").value = item.indirizzo ?? "";
    $("fornitori-civico").value = item.numero_civico ?? "";
    $("fornitori-cap").value = item.cap ?? "";
    $("fornitori-citta").value = item.citta ?? "";
    $("fornitori-provincia").value = item.provincia ?? "";
    $("fornitori-paese").value = item.paese ?? "";
    $("fornitori-email").value = item.email ?? "";
    $("fornitori-telefono").value = item.telefono ?? "";
    $("fornitori-sdi").value = item.codice_destinatario ?? "";
    $("fornitori-pec").value = item.pec ?? "";
    $("fornitori-flag1").checked = Boolean(item.flag1_ing_merce);
    $("fornitori-flag2").checked = Boolean(item.flag2_inventario);
    $("fornitori-attivo").checked = item.attivo;
    aggiornaCampiFornitore();
    $("fornitori-form-title").textContent = `Modifica anagrafica #${item.id}`;
    $("fornitori-error").textContent = "";
    apriDialogFornitore();
  } catch (error) { $("fornitori-error").textContent = error.message; }
}

function aggiornaCampiFornitore() {
  $("fornitori-operativo").hidden = !$("fornitori-role-fornitore").checked;
}

function salvaFornitore() {
  const id = $("fornitori-id").value;
  return saveResource({
    id,
    endpoint: "/api/v1/soggetti",
    formId: "fornitori-form",
    errorId: "fornitori-error",
    reload: loadFornitori,
    onSuccess: () => chiudiDialog("fornitori-dialog"),
    payload: {
      denominazione: $("fornitori-azienda").value.trim(),
      tipo_soggetto: $("fornitori-tipo").value,
      nome: $("fornitori-nome").value.trim() || null,
      cognome: $("fornitori-cognome").value.trim() || null,
      partita_iva: $("fornitori-partita-iva").value.trim() || null,
      codice_fiscale: $("fornitori-codice-fiscale").value.trim() || null,
      indirizzo: $("fornitori-indirizzo").value.trim() || null,
      numero_civico: $("fornitori-civico").value.trim() || null,
      cap: $("fornitori-cap").value.trim() || null,
      citta: $("fornitori-citta").value.trim() || null,
      provincia: $("fornitori-provincia").value.trim() || null,
      paese: $("fornitori-paese").value.trim() || null,
      email: $("fornitori-email").value.trim() || null,
      telefono: $("fornitori-telefono").value.trim() || null,
      codice_destinatario: $("fornitori-sdi").value.trim() || null,
      pec: $("fornitori-pec").value.trim() || null,
      ruolo_cliente: $("fornitori-role-cliente").checked,
      ruolo_fornitore: $("fornitori-role-fornitore").checked,
      flag1_ing_merce: $("fornitori-flag1").checked,
      flag2_inventario: $("fornitori-flag2").checked,
      attivo: $("fornitori-attivo").checked,
    },
  });
}

async function riattivaSoggetto(id) {
  try {
    const item = (await api("/api/v1/soggetti")).find((row) => row.id === id);
    if (!item) return;
    await api(`/api/v1/soggetti/${item.id}`, {
      method: "PUT",
      body: JSON.stringify({ ...item, attivo: true }),
    });
    await loadFornitori();
  } catch (error) {
    alert(error.message);
  }
}

async function disattivaSoggetto(id) {
  if (!confirm(`Disattivare l'anagrafica #${id}?`)) return;
  try {
    await api(`/api/v1/soggetti/${id}`, { method: "DELETE" });
    await loadFornitori();
  } catch (error) {
    alert(error.message);
  }
}

function bindForm(newButtonId, saveButtonId, cancelButtonId, formId, createHandler, saveHandler, cancelHandler) {
  $(newButtonId).addEventListener("click", createHandler);
  $(saveButtonId).addEventListener("click", saveHandler);
  $(cancelButtonId).addEventListener("click", cancelHandler ?? (() => { $(formId).style.display = "none"; }));
}

export function initAnagrafiche() {
  const actions = {
    "edit-dip": editDip,
    "delete-dip": (id) => deleteResource("/api/v1/dipendenti", id, "il dipendente", loadDipendenti),
    "edit-articolo": editArticolo,
    "deactivate-articolo": disattivaArticolo,
    "activate-articolo": riattivaArticolo,
    "edit-categoria": editCategoria,
    "delete-categoria": (id) => deleteResource("/api/v1/categorie", id, "la categoria", loadCategorie),
    "edit-reparto": editReparto,
    "delete-reparto": (id) => deleteResource("/api/v1/reparti", id, "il reparto", loadReparti),
    "edit-fornitore": editFornitore,
    "delete-fornitore": disattivaSoggetto,
    "activate-soggetto": riattivaSoggetto,
  };
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    const action = button && actions[button.dataset.action];
    if (action) action(Number(button.dataset.id));
  });

  bindForm("btn-nuovo-dip", "btn-save-dip", "btn-cancel-dip", "dip-form", nuovaDip, salvaDip,
    () => chiudiDialog("dip-dialog"));
  bindForm("btn-nuovo-articolo", "btn-save-articolo", "btn-cancel-articolo", "articoli-form", nuovoArticolo, salvaArticolo,
    () => chiudiDialog("articoli-dialog"));
  bindForm("btn-nuovo-merc", "btn-save-merc", "btn-cancel-merc", "merc-form", nuovaCategoria, salvaCategoria);
  bindForm("btn-nuovo-reparto", "btn-save-reparto", "btn-cancel-reparto", "reparti-form", nuovoReparto, salvaReparto);
  bindForm("btn-nuovo-fornitore", "btn-save-fornitore", "btn-cancel-fornitore", "fornitori-form", nuovoFornitore, salvaFornitore,
    () => chiudiDialog("fornitori-dialog"));
  ["dip-dialog", "articoli-dialog", "fornitori-dialog"].forEach((id) => {
    $(id).addEventListener("click", (event) => {
      if (event.target === $(id)) chiudiDialog(id);
    });
  });
  $("fornitori-role-fornitore").addEventListener("change", aggiornaCampiFornitore);
  $("articoli-search").addEventListener("input", renderArticoli);
  $("anagrafiche-search").addEventListener("input", renderSoggetti);
  $("anagrafiche-ruolo").addEventListener("change", renderSoggetti);
  $("anagrafiche-stato").addEventListener("change", renderSoggetti);
}
