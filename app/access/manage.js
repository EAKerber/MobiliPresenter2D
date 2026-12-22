import { getUser, login, onAuthChange } from "@netlify/identity";

const byId = (id) => document.getElementById(id);
const loginPanel = byId("loginPanel");
const deniedPanel = byId("deniedPanel");
const managerPanel = byId("managerPanel");
const loginStatus = byId("loginStatus");
const managerStatus = byId("managerStatus");
const grantList = byId("grantList");
let authRevision = 0; let pageSuspended = false;
let grantsRevision = 0;
let pendingSend = null;
const pendingRevocations = new Map();

function clearPendingActions() {
  pendingSend = null;
  pendingRevocations.clear();
}

function rolesFor(user) {
  return new Set([
    ...(Array.isArray(user?.roles) ? user.roles : []),
    ...(Array.isArray(user?.app_metadata?.roles) ? user.app_metadata.roles : []),
  ]);
}

async function renderUser(user) {
  authRevision += 1;
  grantsRevision += 1;
  clearPendingActions();
  grantList.replaceChildren();
  managerStatus.textContent = "";
  byId("sendButton").disabled = false;
  loginStatus.textContent = "";
  loginPanel.hidden = Boolean(user);
  managerPanel.hidden = true;
  deniedPanel.hidden = true;
  if (!user) return;
  if (![...rolesFor(user)].some((role) => role === "admin" || role === "staff")) {
    deniedPanel.hidden = false;
    return;
  }
  managerPanel.hidden = false;
  await refreshGrants();
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || "request_failed");
  const method = options.method || "GET";
  if (!result || (method === "GET" ? !Array.isArray(result.grants) :
      result.ok !== true || (method === "POST" && typeof result.grantId !== "string"))) {
    throw new Error("response_unconfirmed");
  }
  return result;
}

async function refreshGrants() {
  if (managerPanel.hidden) return;
  const session = authRevision;
  const request = ++grantsRevision;
  const isCurrent = () => session === authRevision && request === grantsRevision && !managerPanel.hidden;
  grantList.replaceChildren();
  byId("grantsLoadStatus").replaceChildren();
  try {
    const { grants } = await api("/api/access/grants");
    if (!isCurrent()) return;
    if (!grants.length) {
      const empty = document.createElement("li");
      empty.textContent = accessCopy("empty", "Nenhum acesso registrado.");
      grantList.append(empty);
      return;
    }
    grants.forEach((grant) => {
      const item = document.createElement("li");
      item.className = "grant";
      const details = document.createElement("div");
      const recipient = document.createElement("strong");
      recipient.textContent = grant.recipient_email;
      const state = document.createElement("p");
      const expired = new Date(grant.expires_at).getTime() <= Date.now();
      state.textContent = grant.revoked_at
        ? accessCopy("revoked", "Revogado")
        : expired
          ? accessCopy("expired", "Expirado")
        : grant.redeemed_at
          ? accessCopy("redeemed", "Resgatado · expira {expires}").replace("{expires}", new Date(grant.expires_at).toLocaleString("pt-BR"))
          : accessCopy("pending", "Pendente · expira {expires}").replace("{expires}", new Date(grant.expires_at).toLocaleString("pt-BR"));
      details.append(recipient, state);
      item.append(details);
      if (!grant.revoked_at && new Date(grant.expires_at).getTime() > Date.now()) {
        const revoke = document.createElement("button");
        revoke.className = "secondary";
        revoke.type = "button";
        revoke.textContent = accessCopy("revoke", "Revogar");
        const pending = pendingRevocations.get(grant.id);
        if (pending) {
          pending.button = revoke;
          revoke.disabled = true;
        }
        revoke.addEventListener("click", async () => {
          if (managerPanel.hidden || pendingRevocations.has(grant.id)) return;
          const session = authRevision;
          const action = { button: revoke, hadFocus: document.activeElement === revoke, completed: false };
          pendingRevocations.set(grant.id, action);
          managerStatus.textContent = "";
          revoke.disabled = true;
          try {
            await api("/api/access/grants", {
              method: "DELETE",
              body: JSON.stringify({ grantId: grant.id }),
            });
            if (session !== authRevision) return;
            pendingRevocations.delete(grant.id);
            managerStatus.textContent = accessCopy("revoked", "Revogado");
            await refreshGrants();
            action.completed = true;
          } catch {
            if (session !== authRevision) return;
            managerStatus.textContent = accessCopy("revokeUnconfirmed", "Não foi possível confirmar a revogação. Confira a lista antes de tentar novamente.");
            await refreshGrants();
          } finally {
            if (pendingRevocations.get(grant.id) === action) {
              pendingRevocations.delete(grant.id);
              action.button.disabled = false;
            }
            if (session === authRevision && action.hadFocus &&
                [document.body, revoke, action.button].includes(document.activeElement)) {
              (action.completed ? byId("refreshButton") : action.button).focus();
            }
          }
        });
        item.append(revoke);
      }
      grantList.append(item);
    });
  } catch {
    if (!isCurrent()) return;
    byId("grantsLoadStatus").textContent = accessCopy("loadFailed", "Não foi possível carregar os acessos. Verifique a configuração do serviço.");
  }
}

byId("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const session = authRevision;
  loginStatus.textContent = accessCopy("signingIn", "Entrando…");
  try {
    await login(byId("email").value.trim(), byId("password").value);
    if (session !== authRevision) return;
    const user = await getUser();
    if (session === authRevision) await renderUser(user);
  } catch {
    if (session !== authRevision) return;
    loginStatus.textContent = accessCopy("loginFailed", "Não foi possível entrar. Confira seus dados e tente novamente.");
  }
});

byId("grantForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const session = authRevision;
  const button = byId("sendButton");
  if (managerPanel.hidden || pendingSend) return;
  const action = { hadFocus: document.activeElement === button, sent: false };
  pendingSend = action;
  button.disabled = true;
  managerStatus.textContent = accessCopy("sending", "Enviando…");
  try {
    await api("/api/access/grants", {
      method: "POST",
      body: JSON.stringify({ email: byId("recipient").value.trim() }),
    });
    if (session !== authRevision) return;
    action.sent = true;
    byId("grantForm").reset();
    managerStatus.textContent = accessCopy("sent", "Link enviado. Ele expira em três horas e só pode ser resgatado uma vez.");
    await refreshGrants();
  } catch (error) {
    if (session !== authRevision) return;
    managerStatus.textContent = error.message === "access_service_not_configured"
      ? accessCopy("unavailable", "O envio ainda não está configurado neste ambiente.")
      : error.message === "invalid_email"
        ? accessCopy("sendFailed", "Não foi possível enviar o link. Verifique o email e tente novamente.")
        : accessCopy("sendUnconfirmed", "Não foi possível confirmar o envio. Confira a lista de acessos antes de enviar novamente.");
    if (error.message !== "access_service_not_configured" && error.message !== "invalid_email") await refreshGrants();
  } finally {
    if (pendingSend === action) {
      pendingSend = null;
      button.disabled = false;
      if (session === authRevision && action.hadFocus && [document.body, button].includes(document.activeElement)) {
        (action.sent ? byId("recipient") : button).focus();
      }
    }
  }
});

byId("refreshButton").addEventListener("click", refreshGrants);
onAuthChange((_event, user) => {
  if (pageSuspended) { ++authRevision; ++grantsRevision; return; }
  void renderUser(user);
});
window.addEventListener?.("pagehide", (event) => {
  if (!event.persisted) return;
  pageSuspended = true;
  ++authRevision; ++grantsRevision;
  clearPendingActions();
  loginPanel.hidden = deniedPanel.hidden = managerPanel.hidden = true;
  grantList.replaceChildren();
  byId("grantForm").reset();
  managerStatus.textContent = loginStatus.textContent = "";
});
window.addEventListener?.("pageshow", (event) => {
  if (!event.persisted || !pageSuspended) return;
  pageSuspended = false;
  void initializeAccessManager();
});
async function initializeAccessManager() {
  const session = authRevision;
  try {
    const user = await getUser();
    if (session === authRevision) await renderUser(user);
  } catch {
    if (session === authRevision) await renderUser(null);
  }
}
void initializeAccessManager();

function accessCopy(key, fallback) { return window.CASA_UI_THEME?.getCopy("accessManagement." + key, fallback) ?? fallback; }
