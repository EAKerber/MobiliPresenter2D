(function exposePublicVideoFullscreen(root) {
  "use strict";

  const bindings = new WeakMap();

  function unbind(button) {
    const binding = button && bindings.get(button);
    if (!binding) return false;
    button.removeEventListener("click", binding.onClick);
    binding.document.removeEventListener("fullscreenchange", binding.syncButton);
    binding.document.removeEventListener("webkitfullscreenchange", binding.syncButton);
    root.removeEventListener("pageshow", binding.syncButton);
    root.removeEventListener("pagehide", binding.onPageHide);
    bindings.delete(button);
    return true;
  }

  function bind(button, target, copy, fallbackUrl) {
    if (!button || !target || !copy || !root.document) return false;
    const previous = bindings.get(button);
    if (previous && previous.target === target && previous.copy === copy && previous.fallbackUrl === fallbackUrl) {
      previous.syncButton();
      return true;
    }
    unbind(button);

    const document = root.document;
    const activeElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
    const syncButton = () => {
      const isFullscreen = activeElement() === target;
      const label = isFullscreen ? copy.close : copy.open;
      button.dataset.fullscreen = isFullscreen ? "active" : "inactive";
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
      button.setAttribute("aria-pressed", String(isFullscreen));
    };
    const onClick = () => {
      if (activeElement() === target) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        try { if (exit) Promise.resolve(exit.call(document)).catch(() => {}); } catch (_) {}
        return;
      }

      const request = target.requestFullscreen || target.webkitRequestFullscreen;
      if (!request) {
        if (fallbackUrl) root.open(fallbackUrl, "_blank", "noopener,noreferrer");
        return;
      }
      try { Promise.resolve(request.call(target)).catch(() => {}); } catch (_) {}
    };
    const onPageHide = (event) => {
      // A persisted page returns from the back/forward cache with its listeners intact.
      if (!event.persisted) unbind(button);
    };
    button.addEventListener("click", onClick);
    document.addEventListener("fullscreenchange", syncButton);
    document.addEventListener("webkitfullscreenchange", syncButton);
    root.addEventListener("pageshow", syncButton);
    root.addEventListener("pagehide", onPageHide);
    bindings.set(button, { target, copy, fallbackUrl, document, onClick, syncButton, onPageHide });
    syncButton();
    return true;
  }

  root.CasaPublicVideoFullscreen = Object.freeze({ bind, unbind });
})(window);
