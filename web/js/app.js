import { initAuth } from "./core/auth.js?v=20261220-1";
import { initNavigation } from "./core/navigation.js?v=20261222-3";
import { initScanner } from "./core/scanner.js?v=20261121-5";
import { initTastieraVirtuale } from "./core/tastiera.js?v=20261220-6";
import { initModaleData } from "./core/data-modale.js?v=20261220-1";
import { initModaleLotto } from "./core/lotto-modale.js?v=20261222-3";
import { initPreferenzaTastiera } from "./core/qwerty.js?v=20261207-2";
import { initAdmin } from "./features/admin.js?v=20261121-1";
import { initAnagrafiche } from "./features/anagrafiche.js?v=20261217-4";
import { initDashboard } from "./features/dashboard.js?v=20261129-6";
import { initCategorieCarcassa } from "./features/categorie-carcassa.js?v=20261217-5";
import { initIngressoMerce } from "./features/ingresso-merce.js?v=20261220-7";
import { initPaesi } from "./features/paesi.js?v=20261217-4";
import { initMenu } from "./features/menu.js?v=20261114-3";
import { initPrinting } from "./features/printing.js?v=20261220-6";
import { initProgressivi } from "./features/progressivi.js";
import { initTracciabilita } from "./features/tracciabilita.js?v=20261222-3";
import { initReport } from "./features/report.js?v=20261128-2";
import { initVendite } from "./features/vendite.js?v=20261220-6";

const TEMA_KEY = "gestlab-tema";

function applicaTema(tema) {
  const laboratorio = tema === "laboratorio";
  document.documentElement.dataset.tema = laboratorio ? "laboratorio" : "banco";
  const pulsante = document.getElementById("btn-tema-laboratorio");
  if (!pulsante) return;
  pulsante.setAttribute("aria-pressed", laboratorio ? "true" : "false");
}

function initTema() {
  applicaTema(localStorage.getItem(TEMA_KEY) === "laboratorio" ? "laboratorio" : "banco");
  document.getElementById("btn-tema-laboratorio")?.addEventListener("click", () => {
    const prossimo = document.documentElement.dataset.tema === "laboratorio" ? "banco" : "laboratorio";
    localStorage.setItem(TEMA_KEY, prossimo);
    applicaTema(prossimo);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initTema();
  const showLanding = initNavigation();
  initAuth(showLanding);
  initTastieraVirtuale();
  initModaleData();
  initModaleLotto();
  initPreferenzaTastiera();
  initDashboard();
  initAnagrafiche();
  initIngressoMerce();
  initCategorieCarcassa();
  initPaesi();
  initPrinting();
  initProgressivi();
  initTracciabilita();
  initMenu();
  initVendite();
  initReport();
  initAdmin();
  initScanner();
});
