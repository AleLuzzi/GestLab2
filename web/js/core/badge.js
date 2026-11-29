const ETICHETTE_ALLERGENE = {
  glutine: "GLUTINE",
  crostacei: "CROSTACEI",
  uova: "UOVA",
  pesce: "PESCE",
  arachidi: "ARACHIDI",
  soia: "SOIA",
  latte: "LATTE",
  frutta_a_guscio: "FRUTTA A GUSCIO",
  sedano: "SEDANO",
  senape: "SENAPE",
  sesamo: "SESAMO",
  solfiti: "SOLFITI",
  lupini: "LUPINI",
  molluschi: "MOLLUSCHI",
};

export function etichettaAllergene(nome) {
  const chiave = String(nome ?? "");
  return ETICHETTE_ALLERGENE[chiave] || chiave.replaceAll("_", " ").toUpperCase();
}

export function creaBadgeAllergeni(allergeni) {
  const contenitore = document.createElement("span");
  contenitore.className = "allergeni";
  allergeni.forEach((nome) => {
    const badge = document.createElement("span");
    badge.className = "badge badge-allergene";
    badge.textContent = etichettaAllergene(nome);
    contenitore.appendChild(badge);
  });
  return contenitore;
}

export function classeStatoOperativo(stato) {
  const testo = String(stato ?? "").toLowerCase();
  if (["scaduto", "error", "errore", "scartata", "scartato", "bloccato"].includes(testo)) {
    return "badge badge-allarme";
  }
  if (["entro 48 ore", "pending", "in attesa", "attenzione"].includes(testo)) {
    return "badge badge-attenzione";
  }
  if (["done", "evaso", "consegnata", "saldato", "attiva", "attivo"].includes(testo)) {
    return "badge badge-ok";
  }
  if (["printing", "entro 7 giorni", "info"].includes(testo)) {
    return "badge badge-info";
  }
  return "badge badge-neutro";
}
