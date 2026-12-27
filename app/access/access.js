(() => {
  const button = document.getElementById("confirmAccess");
  const status = document.getElementById("accessStatus");
  let generation = 0;
  let interrupted = false;
  let token = new URLSearchParams(window.location.hash.slice(1)).get("token");

  // Keep the bearer token out of the address bar/history before any interaction.
  if (window.location.hash) {
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  }

  if (!token) {
    setStatusPriority(true);
    status.textContent = copy("accessConfirmation.invalid", "Este link não contém um token válido. Solicite um novo acesso à equipe.");
    return;
  }

  status.textContent = copy("accessConfirmation.found", "Link encontrado. Confirme para resgatar o acesso.");
  button.hidden = false;
  button.addEventListener("click", async () => {
    const requestGeneration = generation;
    button.disabled = true;
    setStatusPriority(false);
    status.textContent = copy("accessConfirmation.validating", "Validando o acesso…");
    try {
      const response = await fetch("/api/access/redeem", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const result = await response.json().catch(() => ({}));
      if (requestGeneration !== generation) return;
      if (!response.ok || result?.ok !== true) throw new Error("invalid_or_expired_link");
      status.textContent = copy("accessConfirmation.confirmed", "Acesso confirmado. Abrindo o configurador…");
      window.location.assign("/config/");
    } catch {
      if (requestGeneration !== generation) return;
      setStatusPriority(true);
      status.textContent = copy("accessConfirmation.failed", "Não foi possível validar este link. Solicite um novo acesso à equipe.");
      button.hidden = true;
    }
  });
  window.addEventListener?.("pagehide", (event) => {
    if (!event.persisted) return;
    interrupted = button.disabled;
    ++generation;
    token = null;
    button.hidden = true;
    button.disabled = true;
    status.textContent = "";
  });
  window.addEventListener?.("pageshow", (event) => {
    if (!event.persisted) return;
    setStatusPriority(true);
    status.textContent = interrupted
      ? copy("accessConfirmation.failed", "Não foi possível validar este link. Solicite um novo acesso à equipe.")
      : copy("accessConfirmation.invalid", "Este link não contém um token válido. Solicite um novo acesso à equipe.");
  });
  function setStatusPriority(blocking) {
    status.setAttribute("role", blocking ? "alert" : "status");
    status.setAttribute("aria-live", blocking ? "assertive" : "polite");
    status.setAttribute("aria-atomic", "true");
  }
  function copy(path, fallback) { return window.CASA_UI_THEME?.getCopy(path, fallback) ?? fallback; }
})();
