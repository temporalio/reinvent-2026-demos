// The standalone demo keeps its external link; booth runs use the lower panel.
(function () {
  "use strict";
  if (parent === window) return;
  const link = document.getElementById("temporal-link");
  if (!link) return;
  link.removeAttribute("target");
  link.textContent = "Temporal UI";
  link.title = "Show workflow in the lower Temporal UI panel";
  const runtime = fetch("/runtime-config.json")
    .then(response => response.ok ? response.json() : null)
    .catch(() => null);

  // Capture before the document-level shared embed handler to route each tap once.
  window.addEventListener("click", async event => {
    if (!(event.target instanceof Element) || event.target.closest("a") !== link) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const execution = new URL(link.href, location.href);
    const config = await runtime;
    try {
      const base = new URL(config.temporalUi, location.origin);
      if (base.origin !== location.origin || !base.pathname.startsWith("/_temporal/")) return;
      const route = execution.pathname.match(/\/namespaces\/[^/]+\/workflows(\/.*)?$/);
      if (!route) return;
      const url = new URL(base.href);
      if (/\/namespaces\/[^/]+\/workflows(?:\/.*)?$/.test(base.pathname)) {
        url.pathname = base.pathname.replace(/\/workflows(?:\/.*)?$/, "/workflows") + (route[1] || "");
      } else {
        url.pathname = base.pathname.replace(/\/$/, "") + route[0];
      }
      url.search = execution.search;
      url.hash = execution.hash;
      parent.postMessage({type: "booth:workflow", url: url.href, activate: true}, location.origin);
    } catch {
      link.title = "Temporal UI is unavailable. Try the lower Temporal UI tab.";
    }
  }, true);
})();
