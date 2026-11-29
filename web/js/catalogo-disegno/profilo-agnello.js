/** Profilo laterale dell'agnello: sagoma e sette tagli cliccabili. */

import { creaGruppoZona } from "./zona-util.js";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Testa, dorso, coscia e quattro zampe. */
const SAGOMA_AGNELLO =
  "M 330 65 C 355 62 385 78 395 105 C 415 102 435 105 432 120 C 428 132 410 136 398 138 C 410 152 440 162 490 164 C 560 167 660 160 755 163 C 825 165 885 185 910 235 C 925 245 935 265 928 285 C 922 295 915 295 912 285 C 910 335 895 380 875 415 L 888 495 L 892 565 C 892 578 865 578 862 565 L 855 495 L 832 425 L 805 495 L 795 565 C 793 578 765 578 765 565 L 772 490 L 788 415 C 710 425 600 425 495 410 L 512 495 L 518 570 C 518 582 490 582 488 570 L 480 495 L 455 425 L 452 495 L 452 568 C 452 580 425 580 425 568 L 422 490 L 415 395 C 375 370 355 320 358 265 C 360 230 345 205 320 192 C 295 188 265 185 245 178 C 232 172 230 152 242 142 C 258 128 272 115 282 92 C 292 72 310 67 330 65 Z";

const D_COLLO = "M 220 50 L 455 50 L 455 155 L 365 260 L 220 260 Z";
const D_SPALLA = "M 455 155 L 520 155 L 540 320 L 425 380 L 365 260 Z";
const D_CARRE = "M 520 155 L 675 155 L 665 305 L 540 320 Z";
const D_SELLA = "M 675 155 L 800 155 L 785 335 L 665 305 Z";
const D_PETTO = "M 425 380 Q 600 275 785 335 L 795 435 Q 600 440 415 415 Z";
const D_COSCIOTTO = "M 800 155 L 950 155 L 950 390 L 820 425 L 775 360 L 785 335 Z";

/** Zampe visibili sotto gli altri tagli: lo stinco non copre il busto. */
const D_STINCO = [
  "M 415 440 L 452 440 L 452 495 L 452 568 C 452 580 425 580 425 568 L 422 490 Z",
  "M 468 448 L 518 448 L 518 570 C 518 582 490 582 488 570 L 480 495 Z",
  "M 762 455 L 808 455 L 805 495 L 795 565 C 793 578 765 578 765 565 L 772 490 Z",
  "M 828 430 L 888 418 L 888 495 L 892 565 C 892 578 865 578 862 565 L 855 495 L 832 425 Z",
];

/** Intero e mezzena restano pulsanti. Ordine dei codici usato dai test. */
export const ZONE_AGNELLO = [
  {
    codice: "AGN-COLLO",
    nome: "Collo di agnello",
    d: D_COLLO,
    testi: [{ t: "Collo", x: 390, y: 185 }],
  },
  {
    codice: "AGN-SPALLA",
    nome: "Spalla di agnello",
    d: D_SPALLA,
    testi: [{ t: "Spalla", x: 455, y: 300 }],
  },
  {
    codice: "AGN-PETTO",
    nome: "Petto di agnello",
    d: D_PETTO,
    testi: [{ t: "Petto", x: 600, y: 390 }],
  },
  {
    codice: "AGN-CARRE",
    nome: "Carrè di agnello",
    d: D_CARRE,
    testi: [{ t: "Carrè", x: 595, y: 230 }],
  },
  {
    codice: "AGN-SELLA",
    nome: "Sella di agnello",
    d: D_SELLA,
    testi: [{ t: "Sella", x: 735, y: 265 }],
  },
  {
    codice: "AGN-COSCIOTTO",
    nome: "Cosciotto di agnello",
    d: D_COSCIOTTO,
    testi: [{ t: "Cosciotto", x: 860, y: 270 }],
  },
  {
    codice: "AGN-STINCO",
    nome: "Stinco di agnello",
    d: D_STINCO,
    testi: [{ t: "Stinco", x: 470, y: 510 }],
  },
];

let sagomaSeq = 0;

/**
 * @param {SVGElement} genitore
 * @param {string} nome
 * @param {Record<string, string>} attributi
 */
function aggiungi(genitore, nome, attributi) {
  const nodo = document.createElementNS(SVG_NS, nome);
  Object.entries(attributi).forEach(([chiave, valore]) => nodo.setAttribute(chiave, valore));
  genitore.appendChild(nodo);
  return nodo;
}

/**
 * Restituisce l'SVG del profilo agnello con le sette zone di taglio.
 * @returns {SVGSVGElement}
 */
export function creaProfiloAgnello() {
  const clipId = `agnello-sagoma-${++sagomaSeq}`;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 1200 650");
  svg.setAttribute("class", "profilo-macelleria profilo-agnello");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Profilo agnello per la selezione del taglio");
  svg.setAttribute("focusable", "false");

  const defs = aggiungi(svg, "defs", {});
  const clip = aggiungi(defs, "clipPath", { id: clipId });
  aggiungi(clip, "path", { d: SAGOMA_AGNELLO });

  aggiungi(svg, "path", {
    d: SAGOMA_AGNELLO,
    class: "profilo-contorno",
    "aria-hidden": "true",
  });

  const zone = aggiungi(svg, "g", { class: "profilo-zone" });
  ZONE_AGNELLO.forEach((zona) => {
    const gruppo = creaGruppoZona(zona);
    gruppo.querySelectorAll(".profilo-zona-forma, .profilo-zona-hit").forEach((nodo) => {
      nodo.setAttribute("clip-path", `url(#${clipId})`);
    });
    zone.appendChild(gruppo);
  });

  aggiungi(svg, "path", {
    d: SAGOMA_AGNELLO,
    class: "profilo-contorno-linea",
    "aria-hidden": "true",
  });

  return svg;
}
