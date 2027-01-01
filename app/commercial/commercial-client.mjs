export class CommercialRequestError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}
export function createCommercialClient({ fetcher = globalThis.fetch, getToken = async () => null } = {}) {
  async function request(action, input) {
    const token = await getToken();

    const headers = { Accept: "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const url = "/api/commercial-negotiations" + (action === "read" ? "?id=" + encodeURIComponent(input.negotiationId) : "");
    const options = { method: action === "read" ? "GET" : "POST", credentials: "same-origin", cache: "no-store", headers };
    if (action !== "read") {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify({ action, input });
    }
    let response;
    try { response = await fetcher(url, options); } catch { throw new CommercialRequestError("network_error"); }
    let body;
    try { body = await response.json(); } catch { throw new CommercialRequestError("invalid_response", response.status); }
    if (!response.ok) throw new CommercialRequestError(body?.error || "request_failed", response.status);
    if (!body?.id || !Number.isSafeInteger(body.revision)) throw new CommercialRequestError("invalid_response", response.status);
    return body;
  }
  return Object.freeze({ request });
}
export function moneyBRL(cents) {
  return Number.isSafeInteger(cents) ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100) : "—";
}
export function discountToBps(value) {
  const normalized = String(value).trim().replace(",", ".");
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const result = Math.round(Number(normalized) * 100);
  return result >= 0 && result <= 10000 ? result : null;
}
