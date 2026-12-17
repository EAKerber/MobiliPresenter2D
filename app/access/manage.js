import { getUser, login, onAuthChange } from "@netlify/identity";

const byId = (id) => document.getElementById(id);
const loginPanel = byId("loginPanel");
const deniedPanel = byId("deniedPanel");
const managerPanel = byId("managerPanel");
const loginStatus = byId("loginStatus");
const managerStatus = byId("managerStatus");
const grantList = byId("grantList");
let authRevision = 0;
let grantsRevision = 0;

function rolesFor(user) {
  return new Set([
    ...(Array.isArray(user?.roles) ? user.roles : []),
    ...(Array.isArray(user?.app_metadata?.roles) ? user.app_metadata.roles : []),
  ]);
}

async function renderUser(user) {
  authRevision += 1;
  grantsRevision += 1;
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
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "request_failed");
  return result;
}

async function refreshGrants() {
  if (managerPanel.hidden) return;
  const session = authRevision;
  const request = ++grantsRevision;
  const isCurrent = () => session === authRevision && request === grantsRevision && !managerPanel.hidden;
  grantList.replaceChildren();
  try {
    const { grants } = await api("/api/access/grants");
    if (!isCurrent()) return;
    if (!grants.length) {
      const empty = document.createElement("li");
      empty.textContent = accessCopy("accessManagement.empty", "Nenhum acesso registrado.");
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
        ? accessCopy("accessManagement.revoked", "Revogado")
        : expired
          ? accessCopy("accessManagement.expired", "Expirado")
        : grant.redeemed_at
          ? accessCopy("accessManagement.redeemed", "Resgatado · expira {expires}").replace("{expires}", new Date(grant.expires_at).toLocaleString("pt-BR"))
          : accessCopy("accessManagement.pending", "Pendente · expira {expires}").replace("{expires}", new Date(grant.expires_at).toLocaleString("pt-BR"));
      details.append(recipient, state);
      item.append(details);
      if (!grant.revoked_at && new Date(grant.expires_at).getTime() > Date.now()) {
        const revoke = document.createElement("button");
        revoke.className = "secondary";
        revoke.type = "button";
        revoke.textContent = accessCopy("accessManagement.revoke", "Revogar");
        revoke.addEventListener("click", async () => {
          const session = authRevision;
          revoke.disabled = true;
          try {
            await api("/api/access/grants", {
              method: "DELETE",
              body: JSON.stringify({ grantId: grant.id }),
            });
            if (session === authRevision) await refreshGrants();
          } catch {
            if (session !== authRevision) return;
            managerStatus.textContent = accessCopy("accessManagement.revokeFailed", "Não foi possível revogar agora. Tente novamente.");
            revoke.disabled = false;
          }
        });
        item.append(revoke);
      }
      grantList.append(item);
    });
  } catch {
    if (!isCurrent()) return;
    managerStatus.textContent = accessCopy("accessManagement.loadFailed", "Não foi possível carregar os acessos. Verifique a configuração do serviço.");
  }
}

byId("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const session = authRevision;
  loginStatus.textContent = accessCopy("accessManagement.signingIn", "Entrando…");
  try {
    await login(byId("email").value.trim(), byId("password").value);
    if (session !== authRevision) return;
    const user = await getUser();
    if (session === authRevision) await renderUser(user);
  } catch {
    if (session !== authRevision) return;
    loginStatus.textContent = accessCopy("accessManagement.loginFailed", "Não foi possível entrar. Confira seus dados e tente novamente.");
  }
});

byId("grantForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const session = authRevision;
  const button = byId("sendButton");
  button.disabled = true;
  managerStatus.textContent = accessCopy("accessManagement.sending", "Enviando…");
  try {
    await api("/api/access/grants", {
      method: "POST",
      body: JSON.stringify({ email: byId("recipient").value.trim() }),
    });
    if (session !== authRevision) return;
    byId("grantForm").reset();
    managerStatus.textContent = accessCopy("accessManagement.sent", "Link enviado. Ele expira em três horas e só pode ser resgatado uma vez.");
    await refreshGrants();
  } catch (error) {
    if (session !== authRevision) return;
    managerStatus.textContent = error.message === "access_service_not_configured"
      ? accessCopy("accessManagement.unavailable", "O envio ainda não está configurado neste ambiente.")
      : accessCopy("accessManagement.sendFailed", "Não foi possível enviar o link. Verifique o email e tente novamente.");
  } finally {
    if (session === authRevision) button.disabled = false;
  }
});

byId("refreshButton").addEventListener("click", refreshGrants);
onAuthChange((_event, user) => { void renderUser(user); });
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

function accessCopy(path, fallback) { return window.CASA_UI_THEME?.getCopy(path, fallback) ?? fallback; }
