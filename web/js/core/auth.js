import {
  api,
  dimenticaTerminale,
  endSession,
  leggiTerminale,
  rinnovaToken,
  setTokens,
} from "../api/client.js";
import { initPostazione, mostraOperatori } from "../features/postazione.js?v=20261217-1";
import { $ } from "./dom.js";

export async function doLogin(email, password, ricorda = false) {
  const data = await api("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password, ricorda_postazione: Boolean(ricorda) }),
  });
  if (!data?.access_token) throw new Error("Credenziali non valide");

  const terminale = data.ruolo === "terminale";
  if (terminale && !ricorda) dimenticaTerminale();
  setTokens(data.access_token, data.refresh_token, { terminale: terminale && ricorda });
  return profilo(data);
}

function profilo(data, modalita) {
  return {
    email: data.email,
    role: data.ruolo,
    tenant_id: data.tenant_id,
    dipendente_id: data.dipendente_id,
    nome_operatore: data.nome_operatore,
    modalita: modalita || (data.ruolo === "terminale" ? "terminale" : "ufficio"),
  };
}

export function logout() {
  return endSession();
}

function showLogin() {
  logout();
  delete document.body.dataset.role;
  delete document.body.dataset.modalita;
  delete document.body.dataset.dipendenteId;
  delete document.body.dataset.nomeOperatore;
  $("view-login").style.display = "flex";
  $("view-operatori").style.display = "none";
  $("view-app").style.display = "none";
  showAuthPanel(resetTokenFromUrl() ? "confirm" : "login");
}

function showApp(user, showLanding) {
  $("view-login").style.display = "none";
  $("view-operatori").style.display = "none";
  $("view-app").style.display = "flex";
  const banco = user.modalita === "banco";
  document.body.dataset.role = user.role || "";
  document.body.dataset.modalita = banco ? "banco" : "ufficio";
  if (user.dipendente_id) document.body.dataset.dipendenteId = String(user.dipendente_id);
  else delete document.body.dataset.dipendenteId;
  if (user.nome_operatore) document.body.dataset.nomeOperatore = user.nome_operatore;
  else delete document.body.dataset.nomeOperatore;
  $("user-email").textContent = banco ? (user.nome_operatore || "") : (user.email || "");
  $("user-role").textContent = user.role || "";
  $("btn-logout").hidden = banco;
  $("btn-cambia-operatore").hidden = !banco;
  $("btn-configurazioni").hidden = user.role !== "admin";
  const isAdmin = user.role === "admin";
  document.querySelectorAll(".admin-only").forEach((element) => {
    element.style.display = isAdmin ? "block" : "none";
  });
  showLanding();
}

async function entraComeOperatore(data, showLanding) {
  setTokens(data.access_token, data.refresh_token);
  showApp(profilo(data, "banco"), showLanding);
}

async function cambiaOperatore() {
  await endSession();
  const salvato = leggiTerminale();
  if (!salvato) {
    showLogin();
    return;
  }
  const data = await rinnovaToken(salvato);
  if (!data || data.ruolo !== "terminale") {
    dimenticaTerminale();
    showLogin();
    return;
  }
  setTokens(data.access_token, data.refresh_token, { terminale: true });
  delete document.body.dataset.role;
  delete document.body.dataset.dipendenteId;
  delete document.body.dataset.nomeOperatore;
  await mostraOperatori();
}

function showAuthPanel(panel) {
  $("login-form").hidden = panel !== "login";
  $("reset-request-form").hidden = panel !== "request";
  $("reset-confirm-form").hidden = panel !== "confirm";
}

function resetTokenFromUrl() {
  return new URLSearchParams(window.location.search).get("reset") || "";
}

function clearResetTokenFromUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete("reset");
  window.history.replaceState({}, "", url.pathname + url.search + url.hash);
}

export function initAuth(showLanding) {
  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("login-error").textContent = "";
    try {
      const user = await doLogin(
        $("login-email").value,
        $("login-password").value,
        $("login-ricorda").checked,
      );
      if (user.role === "terminale") await mostraOperatori();
      else showApp(user, showLanding);
    } catch (error) {
      $("login-error").textContent = error.message;
    }
  });

  $("btn-password-dimenticata").addEventListener("click", () => {
    $("reset-email").value = $("login-email").value;
    $("reset-request-message").textContent = "";
    $("reset-request-message").classList.remove("success");
    showAuthPanel("request");
  });

  $("btn-torna-login").addEventListener("click", () => {
    clearResetTokenFromUrl();
    showAuthPanel("login");
  });

  $("btn-annulla-reset").addEventListener("click", () => {
    clearResetTokenFromUrl();
    showAuthPanel("login");
  });

  $("reset-request-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = $("reset-request-message");
    message.textContent = "";
    message.classList.remove("success");
    try {
      const data = await api("/auth/password-dimenticata", {
        method: "POST",
        body: JSON.stringify({ email: $("reset-email").value }),
      });
      message.textContent = data?.messaggio || "Richiesta registrata.";
      message.classList.add("success");
    } catch (error) {
      message.textContent = error.message;
    }
  });

  $("reset-confirm-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = $("reset-confirm-message");
    message.textContent = "";
    message.classList.remove("success");
    try {
      const data = await api("/auth/password-reimposta", {
        method: "POST",
        body: JSON.stringify({
          token: resetTokenFromUrl(),
          password: $("reset-password").value,
        }),
      });
      message.textContent = data?.messaggio || "Password aggiornata.";
      message.classList.add("success");
      $("reset-password").value = "";
      clearResetTokenFromUrl();
    } catch (error) {
      message.textContent = error.message;
    }
  });

  $("btn-logout").addEventListener("click", showLogin);
  $("btn-cambia-operatore").addEventListener("click", cambiaOperatore);
  initPostazione({
    onOperatore: (data) => entraComeOperatore(data, showLanding),
    onChiusa: showLogin,
  });
  ripristinaPostazione();
}

async function ripristinaPostazione() {
  const salvato = leggiTerminale();
  if (!salvato) {
    showLogin();
    return;
  }
  $("view-login").style.display = "none";
  try {
    const data = await rinnovaToken(salvato);
    if (!data || data.ruolo !== "terminale") {
      dimenticaTerminale();
      showLogin();
      return;
    }
    setTokens(data.access_token, data.refresh_token, { terminale: true });
    await mostraOperatori();
  } catch {
    dimenticaTerminale();
    showLogin();
  }
}
