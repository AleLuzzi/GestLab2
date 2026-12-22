/** Modale a griglia per il banco: lotti FEFO e articoli, niente menù a tendina. */

import { formattaDataBreve } from "./data-modale.js?v=20261220-1";

const PER_PAGINA = 12;

let dialog = null;
let sessione = null;

function modalitaBanco() {
  return document.body.dataset.modalita === "banco";
}

function oggiLocaleISO() {
  const oggi = new Date();
  return `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, "0")}-${String(oggi.getDate()).padStart(2, "0")}`;
}

export function formattaQuantitaLotto(value, unita = "") {
  const numero = Number(value);
  const quantita = Number.isFinite(numero)
    ? new Intl.NumberFormat("it-IT", { maximumFractionDigits: 3 }).format(numero)
    : String(value ?? "—");
  return unita ? `${quantita} ${unita}` : quantita;
}

export function tmcSuperato(lotto, oggi = oggiLocaleISO()) {
  const tmc = lotto?.data_tmc ? String(lotto.data_tmc).slice(0, 10) : "";
  return Boolean(tmc && oggi && tmc < oggi);
}

export function testoDataLotto(lotto, oggi = oggiLocaleISO()) {
  if (lotto?.data_scadenza) {
    const data = formattaDataBreve(String(lotto.data_scadenza).slice(0, 10));
    return data ? `Scadenza ${data}` : "Scadenza";
  }
  if (lotto?.data_tmc) {
    const data = formattaDataBreve(String(lotto.data_tmc).slice(0, 10));
    const base = data ? `TMC ${data}` : "TMC";
    return tmcSuperato(lotto, oggi) ? `${base} · superato, richiede conferma` : base;
  }
  return "Senza scadenza";
}

export function testoLancioLotto(lotto, oggi = oggiLocaleISO()) {
  if (!lotto) return "Seleziona lotto";
  const parti = [lotto.codice_lotto, lotto.articolo, lotto.categoria]
    .map((voce) => String(voce ?? "").trim())
    .filter(Boolean);
  const quantita = formattaQuantitaLotto(lotto.quantita_disponibile, lotto.unita_misura);
  return `${parti.join(" · ")} — ${quantita} · ${testoDataLotto(lotto, oggi)}`;
}

export function testoLancioArticolo(articolo, mostraCategoria = false) {
  if (!articolo) return "Seleziona articolo";
  const codice = articolo.codice ? ` · ${articolo.codice}` : "";
  const categoria = mostraCategoria && articolo.categoria?.trim()
    ? ` · ${articolo.categoria.trim()}`
    : "";
  const unita = articolo.unita_misura ? ` (${articolo.unita_misura})` : "";
  return `${articolo.nome}${codice}${unita}${categoria}`;
}

export function voceDaLotto(lotto, oggi = oggiLocaleISO(), opzioni = {}) {
  return {
    id: lotto.id,
    titolo: lotto.codice_lotto || "Lotto",
    sottotitolo: [lotto.articolo, lotto.categoria].filter(Boolean).join(" · ") || "Articolo",
    meta: `${formattaQuantitaLotto(lotto.quantita_disponibile, lotto.unita_misura)} · ${testoDataLotto(lotto, oggi)}`,
    badge: opzioni.primo ? "Scadenza più vicina" : "",
    avviso: tmcSuperato(lotto, oggi),
  };
}

export function voceDaArticolo(articolo, mostraCategoria = false) {
  const dettagli = [
    articolo.codice,
    mostraCategoria ? articolo.categoria?.trim() : "",
  ].filter(Boolean);
  return {
    id: articolo.id,
    titolo: articolo.nome || "Articolo",
    sottotitolo: dettagli.join(" · "),
    meta: articolo.unita_misura ? `Unità ${articolo.unita_misura}` : "",
    badge: "",
    avviso: false,
  };
}

export function paginaLotti(lotti, pagina = 0, perPagina = PER_PAGINA) {
  const elenco = Array.isArray(lotti) ? lotti : [];
  const totale = elenco.length;
  const pagine = Math.max(1, Math.ceil(totale / perPagina) || 1);
  const paginaAdatta = Math.min(Math.max(0, Number(pagina) || 0), pagine - 1);
  const inizio = paginaAdatta * perPagina;
  return {
    voci: elenco.slice(inizio, inizio + perPagina),
    pagine,
    pagina: paginaAdatta,
    totale,
  };
}

export function paginaDelLotto(lotti, id, perPagina = PER_PAGINA) {
  const indice = (Array.isArray(lotti) ? lotti : []).findIndex(
    (lotto) => String(lotto.id) === String(id),
  );
  if (indice < 0) return 0;
  return Math.floor(indice / perPagina);
}

function vociDaOpzioni(opzioni) {
  if (Array.isArray(opzioni.voci)) return opzioni.voci;
  const oggi = opzioni.oggi || oggiLocaleISO();
  return (Array.isArray(opzioni.lotti) ? opzioni.lotti : []).map((lotto, indice) => (
    voceDaLotto(lotto, oggi, { primo: indice === 0 })
  ));
}

function assicuratiDialog() {
  if (dialog) return dialog;
  dialog = document.createElement("dialog");
  dialog.id = "lotto-modale";
  dialog.className = "lotto-scelta-modale";
  dialog.setAttribute("aria-labelledby", "lotto-modale-titolo");
  dialog.innerHTML = `
    <div class="lotto-scelta-testata">
      <h2 id="lotto-modale-titolo" data-lotto-titolo>Lotto da consumare</h2>
      <button type="button" class="lotto-scelta-annulla" data-lotto-azione="annulla">ANNULLA</button>
    </div>
    <p class="lotto-scelta-aiuto" data-lotto-aiuto>Il lotto con scadenza più vicina è in cima. Tocca un lotto per sceglierlo.</p>
    <p class="lotto-scelta-stato" data-lotto-stato aria-live="polite"></p>
    <div class="lotto-scelta-griglia" data-lotto-griglia role="group" aria-label="Lotti disponibili"></div>
    <div class="lotto-scelta-pagine">
      <button type="button" class="lotto-scelta-pagina" data-lotto-delta="-1">< INDIETRO</button>
      <button type="button" class="lotto-scelta-pagina" data-lotto-delta="1">AVANTI ></button>
    </div>
  `;
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    chiudiModale({ confermata: false, id: null });
  });
  dialog.addEventListener("click", (event) => {
    if (!sessione) return;
    const tasto = event.target.closest("button");
    if (!tasto) return;
    if (tasto.dataset.lottoAzione === "annulla") {
      chiudiModale({ confermata: false, id: null });
      return;
    }
    if (tasto.dataset.lottoDelta !== undefined) {
      if (tasto.disabled) return;
      sessione.pagina += Number(tasto.dataset.lottoDelta);
      disegnaModale();
      return;
    }
    const voce = tasto.closest("[data-lotto-id]");
    if (voce?.dataset.lottoId) {
      chiudiModale({ confermata: true, id: voce.dataset.lottoId });
    }
  });
  document.body.appendChild(dialog);
  return dialog;
}

function chiudiModale(risultato) {
  if (!sessione || sessione.chiusa) return;
  const attiva = sessione;
  attiva.chiusa = true;
  sessione = null;
  if (dialog?.open) dialog.close();
  attiva.ritorno?.focus?.();
  attiva.resolve(risultato);
}

function disegnaModale() {
  if (!dialog || !sessione) return;
  const vista = paginaLotti(sessione.voci, sessione.pagina);
  sessione.pagina = vista.pagina;
  dialog.querySelector("[data-lotto-titolo]").textContent = sessione.titolo;
  dialog.querySelector("[data-lotto-aiuto]").textContent = sessione.aiuto;
  dialog.querySelector("[data-lotto-griglia]").setAttribute("aria-label", sessione.titolo);
  dialog.querySelector("[data-lotto-stato]").textContent = vista.totale
    ? `Pagina ${vista.pagina + 1} di ${vista.pagine}, ${vista.totale} ${sessione.nomeElenco}`
    : sessione.vuoto;

  const griglia = dialog.querySelector("[data-lotto-griglia]");
  griglia.replaceChildren();
  if (!vista.totale) {
    const vuoto = document.createElement("p");
    vuoto.className = "lotto-scelta-vuoto";
    vuoto.textContent = sessione.vuoto;
    griglia.appendChild(vuoto);
  } else {
    vista.voci.forEach((voce) => {
      const tasto = document.createElement("button");
      tasto.type = "button";
      tasto.className = "lotto-scelta-voce";
      tasto.dataset.lottoId = String(voce.id);
      const selezionato = String(voce.id) === String(sessione.selezionatoId);
      tasto.setAttribute("aria-pressed", String(selezionato));

      const testa = document.createElement("span");
      testa.className = "lotto-scelta-testa";
      const codice = document.createElement("strong");
      codice.className = "lotto-scelta-codice";
      codice.textContent = voce.titolo || "Voce";
      testa.appendChild(codice);
      if (voce.badge) {
        const badge = document.createElement("span");
        badge.className = "lotto-scelta-fefo";
        badge.textContent = voce.badge;
        testa.appendChild(badge);
      }
      if (selezionato) {
        const badge = document.createElement("span");
        badge.className = "lotto-scelta-attuale";
        badge.textContent = "Selezionato";
        testa.appendChild(badge);
      }

      tasto.appendChild(testa);
      if (voce.sottotitolo) {
        const articolo = document.createElement("span");
        articolo.className = "lotto-scelta-articolo";
        articolo.textContent = voce.sottotitolo;
        tasto.appendChild(articolo);
      }
      if (voce.meta) {
        const meta = document.createElement("span");
        meta.className = "lotto-scelta-meta";
        meta.textContent = voce.meta;
        tasto.appendChild(meta);
      }
      if (voce.avviso) tasto.classList.add("lotto-scelta-scaduto");
      griglia.appendChild(tasto);
    });
  }

  const indietro = dialog.querySelector('[data-lotto-delta="-1"]');
  const avanti = dialog.querySelector('[data-lotto-delta="1"]');
  const piuPagine = vista.pagine > 1;
  indietro.disabled = !piuPagine || vista.pagina === 0;
  avanti.disabled = !piuPagine || vista.pagina >= vista.pagine - 1;
}

/**
 * @param {{
 *   titolo?: string,
 *   aiuto?: string,
 *   vuoto?: string,
 *   nomeElenco?: string,
 *   lotti?: Array<object>,
 *   voci?: Array<object>,
 *   selezionatoId?: string|number|null,
 *   oggi?: string,
 * }} [opzioni]
 * @returns {Promise<{ confermata: boolean, id: string|null }>}
 */
export function apriModaleLotto(opzioni = {}) {
  if (!modalitaBanco()) {
    return Promise.resolve({ confermata: false, id: null });
  }
  if (sessione) chiudiModale({ confermata: false, id: null });
  const finestra = assicuratiDialog();
  const voci = vociDaOpzioni(opzioni);
  return new Promise((resolve) => {
    sessione = {
      resolve,
      ritorno: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      titolo: opzioni.titolo || "Lotto da consumare",
      aiuto: opzioni.aiuto || "Il lotto con scadenza più vicina è in cima. Tocca un lotto per sceglierlo.",
      vuoto: opzioni.vuoto || "Nessun lotto disponibile.",
      nomeElenco: opzioni.nomeElenco || "lotti",
      voci,
      selezionatoId: opzioni.selezionatoId ?? "",
      pagina: paginaDelLotto(voci, opzioni.selezionatoId),
      chiusa: false,
    };
    disegnaModale();
    finestra.showModal();
  });
}

export function initModaleLotto() {
  assicuratiDialog();
}
