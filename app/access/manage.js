import { getUser, login, onAuthChange } from "@netlify/identity";

const byId = (id) => document.getElementById(id);
const loginPanel = byId("loginPanel");
const deniedPanel = byId("deniedPanel");
const managerPanel = byId("managerPanel");
const loginStatus = byId("loginStatus");
const managerStatus = byId("managerStatus");
const grantList = byId("grantList");

function setFeedbackPriority(element, blocking) {
  element.setAttribute("role", blocking ? "alert" : "status");
  element.setAttribute("aria-live", blocking ? "assertive" : "polite");
  element.setAttribute("aria-atomic", "true");
}
let authRevision = 0; let pageSuspended = false;
let grantsRevision = 0;
let pendingSend = null;
const pendingRevocations = new Map();
let grantsLoaded = false, activePrincipal = null;
let grantsStale = false;
let loadedGrants = [], nextGrantCursor = null;
const validCursor = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
let revokeButtons = [];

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
  if (retainAccessPrincipal(user)) return;
  authRevision += 1; grantsRevision += 1;
  clearPendingActions();
  byId("grantForm").reset(); grantList.replaceChildren();
  grantsLoaded = grantsStale = false;
  loadedGrants = []; nextGrantCursor = null; byId("moreGrantsButton").hidden = true;
  revokeButtons = [];
  byId("grantsRefreshStatus").textContent = "";
  byId("grantsLoadStatus").textContent = "";
  grantList.setAttribute("aria-busy", "false");
  managerStatus.textContent = "";
  byId("sendButton").disabled = false;
  loginStatus.textContent = "";
  setFeedbackPriority(loginStatus, false);
  setFeedbackPriority(managerStatus, false);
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

async function api(path, options = {}, expectedGrantId = null) {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(result?.error || "request_failed");
    error.status = response.status;
    throw error;
  }
  const method = options.method || "GET";
  if (!result || (method === "GET" ? !validGrantList(result.grants) :
      result.ok !== true || (method === "POST" && (typeof result.grantId !== "string" || !result.grantId.trim())) ||
      (method === "DELETE" && (!expectedGrantId || result.grantId !== expectedGrantId)))) {
    throw new Error("response_unconfirmed");
  }
  return result;
}

// An authorization failure invalidates the whole view and all in-flight work.
function handleAccessDenied(error, session) {
  if (session !== authRevision || ![401, 403].includes(error?.status)) return false;
  void renderUser(null);
  if (error.status === 403) {
    loginPanel.hidden = true;
    deniedPanel.hidden = false;
    loginStatus.textContent = accessCopy("permissionLost", "Sem permissão para gerenciar acessos.");
  } else {
    loginStatus.textContent = accessCopy("sessionExpired", "Sessão expirada. Entre novamente.");
  }
  return true;
}

async function refreshGrants(more = false) {
  if (managerPanel.hidden || (more && (!nextGrantCursor || grantsStale))) return;
  const cursor = more ? nextGrantCursor : null;
  const hadMoreFocus = more && document.activeElement === byId("moreGrantsButton");
  const previousCount = loadedGrants.length;
  const session = authRevision;
  const request = ++grantsRevision;
  const isCurrent = () => session === authRevision && request === grantsRevision && !managerPanel.hidden;
  grantsStale = true;
  byId("moreGrantsButton").disabled = true;
  revokeButtons.forEach((button) => { button.disabled = true; });
  grantList.setAttribute("aria-busy", "true");
  byId("grantsRefreshStatus").textContent = accessCopy("loading", "Carregando acessos…");
  byId("grantsLoadStatus").replaceChildren();
  try {
    const page = await api("/api/access/grants" + (cursor ? "?before=" + encodeURIComponent(cursor) : ""));
    if (!isCurrent()) return;
    if (page.nextCursor != null && (!validCursor(page.nextCursor) || page.nextCursor === cursor)) throw new Error("invalid_cursor");
    const grants = more ? [...loadedGrants, ...page.grants] : page.grants;
    if (!validGrantList(grants)) throw new Error("duplicate_grants");
    loadedGrants = grants; nextGrantCursor = page.nextCursor ?? null;
    byId("moreGrantsButton").hidden = !nextGrantCursor;
    grantsLoaded = true;
    grantsStale = false;
    revokeButtons = [];
    grantList.replaceChildren();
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
        revokeButtons.push(revoke);
        const pending = pendingRevocations.get(grant.id);
        if (pending) {
          pending.button = revoke;
          revoke.disabled = true;
        }
        revoke.addEventListener("click", async () => {
          if (managerPanel.hidden || grantsStale || pendingRevocations.has(grant.id)) return;
          const session = authRevision;
          const action = { button: revoke, hadFocus: document.activeElement === revoke, completed: false };
          pendingRevocations.set(grant.id, action);
          setFeedbackPriority(managerStatus, false);
          managerStatus.textContent = "";
          revoke.disabled = true;
          try {
            await api("/api/access/grants", {
              method: "DELETE",
              body: JSON.stringify({ grantId: grant.id }),
            }, grant.id);
            if (session !== authRevision) return;
            pendingRevocations.delete(grant.id);
            managerStatus.textContent = accessCopy("revoked", "Revogado");
            await refreshGrants();
            action.completed = true;
          } catch (error) {
            if (session !== authRevision || handleAccessDenied(error, session)) return;
            setFeedbackPriority(managerStatus, true);
            managerStatus.textContent = accessCopy("revokeUnconfirmed", "Não foi possível confirmar a revogação. Confira a lista antes de tentar novamente.");
            await refreshGrants();
          } finally {
            if (pendingRevocations.get(grant.id) === action) {
              pendingRevocations.delete(grant.id);
              action.button.disabled = grantsStale;
            }
            if (session === authRevision && action.hadFocus &&
                [document.body, revoke, action.button].includes(document.activeElement)) {
              (action.completed || grantsStale ? byId("refreshButton") : action.button).focus();
            }
          }
        });
        item.append(revoke);
      }
      grantList.append(item);
    });
    if (hadMoreFocus && byId("moreGrantsButton").hidden &&
        [document.body, byId("moreGrantsButton")].includes(document.activeElement)) {
      (grantList.children[previousCount]?.querySelector("button") || byId("refreshButton")).focus();
    }
  } catch (error) {
    if (!isCurrent() || handleAccessDenied(error, session)) return;
    byId("grantsLoadStatus").textContent = grantsLoaded
      ? accessCopy("refreshFailed", "Não foi possível atualizar os acessos. A lista exibida pode estar desatualizada. Atualize antes de revogar.")
      : accessCopy("loadFailed", "Não foi possível carregar os acessos. Verifique a configuração do serviço.");
  } finally {
    if (isCurrent()) {
      byId("moreGrantsButton").disabled = grantsStale;
      grantList.setAttribute("aria-busy", "false");
      byId("grantsRefreshStatus").textContent = "";
    }
  }
}

byId("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const session = authRevision;
  setFeedbackPriority(loginStatus, false);
  loginStatus.textContent = accessCopy("signingIn", "Entrando…");
  try {
    await login(byId("email").value.trim(), byId("password").value);
    if (session !== authRevision) return;
    const user = await getUser();
    if (session === authRevision) await renderUser(user);
  } catch {
    if (session !== authRevision) return;
    setFeedbackPriority(loginStatus, true);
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
  setFeedbackPriority(managerStatus, false);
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
    if (session !== authRevision || handleAccessDenied(error, session)) return;
    setFeedbackPriority(managerStatus, true);
    managerStatus.textContent = error?.message === "access_service_not_configured"
      ? accessCopy("unavailable", "O envio ainda não está configurado neste ambiente.")
      : error?.message === "invalid_email"
        ? accessCopy("sendFailed", "Não foi possível enviar o link. Verifique o email e tente novamente.")
        : accessCopy("sendUnconfirmed", "Não foi possível confirmar o envio. Confira a lista de acessos antes de enviar novamente.");
    if (error?.message !== "access_service_not_configured" && error?.message !== "invalid_email") await refreshGrants();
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

byId("refreshButton").addEventListener("click", () => refreshGrants());
byId("moreGrantsButton").addEventListener("click", () => refreshGrants(true));
onAuthChange((_event, user) => {
  if (pageSuspended) { ++authRevision; ++grantsRevision; return; }
  void renderUser(user);
});
window.addEventListener?.("pagehide", (event) => {
  if (!event.persisted) return;
  pageSuspended = true; activePrincipal = null;
  ++authRevision; ++grantsRevision;
  clearPendingActions();
  loginPanel.hidden = deniedPanel.hidden = managerPanel.hidden = true;
  grantList.replaceChildren();
  grantsLoaded = grantsStale = false;
  revokeButtons = [];
  grantList.setAttribute("aria-busy", "false");
  byId("grantsRefreshStatus").textContent = byId("grantsLoadStatus").textContent = "";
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

function validGrantList(grants) {
  if (!Array.isArray(grants)) return false;
  const ids = new Set();
  return grants.every((grant) => {
    if (!grant || typeof grant.id !== "string" || !grant.id.trim() || ids.has(grant.id) ||
        typeof grant.recipient_email !== "string" || !grant.recipient_email.trim() ||
        typeof grant.expires_at !== "string" || !Number.isFinite(Date.parse(grant.expires_at))) return false;
    ids.add(grant.id);
    return true;
  });
}


// A repeated Identity notification for the same account must not unlock an
// in-flight write. A changed account or role invalidates the old view.
function retainAccessPrincipal(user) {
  const identifier = [user?.id, user?.email].find(value => typeof value === "string" && value.trim());
  const principal = identifier ? JSON.stringify([identifier, [...rolesFor(user)].sort()]) : null;
  if (principal && principal === activePrincipal) return true;
  activePrincipal = principal;
  return false;
}
