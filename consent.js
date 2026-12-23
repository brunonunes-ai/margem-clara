"use strict";

(function initializeConsent(global) {
  const storageKey = "calculadora-nova-reforma.cookie-consent.v1";
  const adScriptUrl = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-6675017048254567";
  let banner;

  function readConsent() {
    try {
      const value = global.localStorage.getItem(storageKey);
      return value === "accepted" || value === "essential" ? value : null;
    } catch (_) { return null; }
  }

  function loadAds() {
    if (!global.document || global.document.querySelector(`script[src="${adScriptUrl}"]`)) return;
    const script = global.document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = adScriptUrl;
    global.document.head.appendChild(script);
  }

  function setConsent(value) {
    try { global.localStorage.setItem(storageKey, value); } catch (_) {}
    if (banner) banner.remove();
    if (value === "accepted") loadAds();
  }

  function createBanner() {
    if (!global.document || global.document.body) {
      if (readConsent() !== null) {
        if (readConsent() === "accepted") loadAds();
        return;
      }
    } else return;

    banner = global.document.createElement("aside");
    banner.setAttribute("aria-label", "Preferências de privacidade");
    banner.style.cssText = "position:fixed;z-index:9999;left:16px;right:16px;bottom:16px;max-width:720px;margin:auto;padding:14px 16px;background:#fff;border:1px solid #dfe5dd;border-radius:14px;box-shadow:0 12px 34px rgba(24,40,27,.16);color:#17231d;";
    banner.innerHTML =
      "<strong>Privacidade e anúncios</strong>" +
      "<p style=\"margin:6px 0 10px;color:#56635a;font-size:13px\">Usamos armazenamento local para salvar suas premissas e podemos usar cookies de publicidade do Google. Você pode aceitar anúncios ou continuar apenas com recursos essenciais.</p>" +
      "<div style=\"display:flex;gap:8px;flex-wrap:wrap\">" +
      "<button type=\"button\" data-consent=\"accepted\" style=\"padding:8px 12px;border:0;border-radius:8px;background:#226b4b;color:#fff;font:inherit;cursor:pointer\">Aceitar anúncios</button>" +
      "<button type=\"button\" data-consent=\"essential\" style=\"padding:8px 12px;border:1px solid #cfd7cf;border-radius:8px;background:#fff;color:#226b4b;font:inherit;cursor:pointer\">Somente essenciais</button>" +
      "<a href=\"/privacidade.html\" style=\"align-self:center;color:#226b4b;font-size:13px\">Política de Privacidade</a>" +
      "</div>";
    banner.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => setConsent(button.dataset.consent));
    });
    global.document.body.appendChild(banner);
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { storageKey, readConsent, setConsent, loadAds };
  if (global.document) {
    if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", createBanner);
    else createBanner();
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
