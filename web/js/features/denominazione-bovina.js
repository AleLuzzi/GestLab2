/** Anteprima lato banco. Il server ricalcola gli stessi testi al salvataggio. */

const OPZIONI = {
  Vitello: [{ value: "V", label: "V — Vitello (fino a 8 mesi)" }],
  Bovino: [
    { value: "Z", label: "Z — Vitellone (da 8 a 12 mesi)" },
    { value: "A", label: "A — Maschio non castrato (12-24 mesi)" },
    { value: "B", label: "B — Maschio non castrato (da 24 mesi)" },
    { value: "C", label: "C — Maschio castrato (da 12 mesi)" },
    { value: "D", label: "D — Femmina che ha già figliato" },
    { value: "E", label: "E — Altra femmina (da 12 mesi)" },
  ],
};

const FRASI = {
  V: ["Vitello", "Età alla macellazione: fino a 8 mesi"],
  Z: ["Vitellone", "Età alla macellazione: da 8 a 12 mesi"],
  A: ["Bovino adulto", ""],
  B: ["Bovino adulto", ""],
  C: ["Bovino adulto", ""],
  D: ["Bovino adulto", ""],
  E: ["Bovino adulto", ""],
};

export const FORMULE_ALLEVAMENTO = [
  "più Stati membri dell'UE",
  "più paesi non UE",
  "più paesi UE e non UE",
];

export function categoriaRichiedeIdentitaBovina(categoria) {
  return categoria === "Vitello" || categoria === "Bovino";
}

export function categoriaRichiedeIdentita1337(categoria) {
  return ["Suino", "Agnello", "Capretto", "Pollame"].includes(categoria);
}

export function testoOrigine1337({ allevato, macellato, origineUnica }) {
  const macellazione = paeseSingolo(macellato);
  if (origineUnica) {
    const paese = paeseSingolo(allevato) || macellazione;
    return paese ? `Origine: ${paese}` : "";
  }
  const allevamento = testoAllevamento(allevato);
  if (allevamento && macellazione) {
    return `Allevato in: ${allevamento}. Macellato in: ${macellazione}.`;
  }
  if (allevamento) return `Allevato in: ${allevamento}.`;
  if (macellazione) return `Macellato in: ${macellazione}.`;
  return "";
}

export function testoImportNonUe(paeseMacellazione) {
  const paese = paeseSingolo(paeseMacellazione);
  return paese ? `Origine: non UE. Macellato in: ${paese}.` : "Origine: non UE";
}

function testoAllevamento(valore) {
  const testo = String(valore || "").trim().replace(/\s+/g, " ");
  if (FORMULE_ALLEVAMENTO.includes(testo)) return testo;
  return paesi(valore).join(", ");
}

export function denominazioneDaCategoria(categoria) {
  return (FRASI[categoria] || [""])[0];
}

export function opzioniCategoriaBovina(categoria) {
  return OPZIONI[categoria] || [];
}

export function anteprimaBovina({
  categoria,
  paeseNascita,
  paeseIngrasso,
  paeseMacellazione,
  nomeArticolo,
}) {
  const voci = FRASI[categoria] || null;
  if (!voci) return "";
  const [denominazione, frase] = voci;
  const origine = testoOrigine(paeseNascita, paeseIngrasso, paeseMacellazione);
  const parti = [`Denominazione: ${denominazione}`];
  if (frase) parti.push(frase);
  if (origine) parti.push(origine);
  if (nomeArticolo) parti.push(`In etichetta: ${nomeVendita(nomeArticolo, denominazione)}`);
  return parti.join(" · ");
}

export function nomeVendita(nomeArticolo, denominazione) {
  const base = String(nomeArticolo || "").trim().replace(/\s+/g, " ");
  const taglio = senzaSpecie(base) || base;
  if (denominazione === "Vitello") return `${taglio} di vitello`;
  if (denominazione === "Vitellone") return `${taglio} di vitellone`;
  if (denominazione === "Bovino adulto") return `${taglio} di bovino adulto`;
  return base;
}

export function testoOrigine(paeseNascita, paeseIngrasso, paeseMacellazione) {
  const nascita = paeseSingolo(paeseNascita);
  const macellazione = paeseSingolo(paeseMacellazione);
  const ingrasso = paesi(paeseIngrasso);
  if (!nascita || !macellazione || ingrasso.length === 0) return "";
  if (
    ingrasso.length === 1
    && nascita.toLocaleLowerCase("it-IT") === ingrasso[0].toLocaleLowerCase("it-IT")
    && nascita.toLocaleLowerCase("it-IT") === macellazione.toLocaleLowerCase("it-IT")
  ) {
    return `Origine: ${nascita}`;
  }
  return `Nato in: ${nascita}. Allevato in: ${ingrasso.join(", ")}. Macellato in: ${macellazione}.`;
}

function senzaSpecie(nome) {
  const suffissi = [
    " di bovino adulto",
    " di vitellone",
    " di vitello",
    " di bovino",
    " bovina",
    " bovine",
    " bovino",
  ];
  const ridotto = nome.toLocaleLowerCase("it-IT");
  for (const suffisso of suffissi) {
    if (ridotto.endsWith(suffisso)) return nome.slice(0, -suffisso.length).trim();
  }
  return nome;
}

function paesi(valore) {
  const visti = new Set();
  const parti = [];
  String(valore || "").replaceAll(";", ",").split(",").forEach((parte) => {
    const nome = parte.trim().replace(/\s+/g, " ");
    const chiave = nome.toLocaleLowerCase("it-IT");
    if (!nome || visti.has(chiave)) return;
    visti.add(chiave);
    parti.push(nome);
  });
  return parti;
}

function paeseSingolo(valore) {
  const parti = paesi(valore);
  return parti.length === 1 ? parti[0] : "";
}
