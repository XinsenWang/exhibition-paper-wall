/**
 * Minimalist archival publisher SVG emblems (monochrome/duotone museum plaque grade).
 * Also exported as standalone files under assets/icons/*.svg for direct asset reuse.
 */
(function (ns) {
  "use strict";

  const PUBLISHER_SVGS = {
    elsevier: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.2" y="2.2" width="19.6" height="19.6" rx="3" stroke="currentColor" stroke-width="1.5"/>
      <path d="M12 19V9.5M12 9.5C12 6.8 9.2 5.4 6.6 6.2M12 9.5C12 6.8 14.8 5.4 17.4 6.2M12 12.6C9.9 11.4 8.2 11.4 6.6 12.2M12 12.6C14.1 11.4 15.8 11.4 17.4 12.2" stroke="#c85a23" stroke-width="1.55" stroke-linecap="round"/>
      <circle cx="12" cy="6.2" r="1.25" fill="#c85a23"/>
    </svg>`,

    nature: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.2" y="2.2" width="19.6" height="19.6" rx="2.5" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="1.4"/>
      <text x="12" y="16.8" text-anchor="middle" font-family="Georgia, serif" font-size="14.5" font-weight="700" fill="currentColor">n</text>
      <circle cx="17.2" cy="7.2" r="1.5" fill="#b43c2c"/>
    </svg>`,

    springer: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.2" y="2.2" width="19.6" height="19.6" rx="3" stroke="currentColor" stroke-width="1.4"/>
      <path d="M8.5 18.2H16.2L15.4 14.4C15.1 12.6 16.5 11.2 16.8 9.2C17 7.6 15.6 6.1 13.7 5.8L12.6 4.7L11.6 6.1C9.7 6.8 8.4 8.5 8.2 10.6L10.8 10.1L9.6 12.8L8.5 18.2Z" stroke="#2c5c85" stroke-width="1.45" stroke-linejoin="round"/>
    </svg>`,

    ieee: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2.4L21.6 12L12 21.6L2.4 12L12 2.4Z" stroke="#1e5688" stroke-width="1.55" stroke-linejoin="round"/>
      <path d="M12 6.8V17.2M8.2 10.6L12 6.8L15.8 10.6M8.2 13.4L12 17.2L15.8 13.4" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,

    mdpi: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.4" y="4.2" width="19.2" height="15.6" rx="2.4" stroke="currentColor" stroke-width="1.45"/>
      <path d="M6.2 15.4V8.8L9.6 13.1L13 8.8V15.4M15.8 15.4V8.8H17.6" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="17.8" cy="14.6" r="1.2" fill="#8e5a3b"/>
    </svg>`,

    taylor: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.4" stroke="currentColor" stroke-width="1.45"/>
      <path d="M7.5 8.5H16.5M12 8.5V16.8M10 13.2H15.2" stroke="#3c5f72" stroke-width="1.55" stroke-linecap="round"/>
    </svg>`,

    wiley: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.4" y="2.4" width="19.2" height="19.2" rx="2.5" stroke="currentColor" stroke-width="1.45"/>
      <path d="M6.2 8.2L8.7 16.2L12 10.2L15.3 16.2L17.8 8.2" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,

    science: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.4" y="2.4" width="19.2" height="19.2" rx="2.5" stroke="#a63c2e" stroke-width="1.45"/>
      <text x="12" y="16.7" text-anchor="middle" font-family="Georgia, serif" font-size="14" font-weight="700" fill="#a63c2e">S</text>
    </svg>`,

    arxiv: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.4" y="2.4" width="19.2" height="19.2" rx="2.5" stroke="currentColor" stroke-width="1.4"/>
      <path d="M7 7L17 17M17 7L7 17" stroke="#9e3529" stroke-width="1.7" stroke-linecap="round"/>
    </svg>`,

    generic: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 3.5H14.5L18.5 7.5V20.5H6V3.5Z" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"/>
      <path d="M14.2 3.8V7.8H18.2M8.8 11.4H15.4M8.8 14.6H15.4M8.8 17.6H12.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>
    </svg>`,
  };

  function resolvePublisherKey(publisher, journal) {
    const hay = `${publisher || ""} ${journal || ""}`.toLowerCase();
    if (hay.includes("elsevier") || hay.includes("sciencedirect") || hay.includes("results in engineering") || hay.includes("applied energy") || hay.includes("building and environment")) {
      return "elsevier";
    }
    if (hay.includes("nature") || hay.includes("communications") || hay.includes("scientific reports")) {
      return "nature";
    }
    if (hay.includes("springer") || hay.includes("bmc")) {
      return "springer";
    }
    if (hay.includes("ieee")) {
      return "ieee";
    }
    if (hay.includes("mdpi") || hay.includes("energies") || hay.includes("sustainability") || hay.includes("buildings")) {
      return "mdpi";
    }
    if (hay.includes("taylor") || hay.includes("francis") || hay.includes("routledge")) {
      return "taylor";
    }
    if (hay.includes("wiley")) {
      return "wiley";
    }
    if (hay.includes("science") || hay.includes("aaas")) {
      return "science";
    }
    if (hay.includes("arxiv")) {
      return "arxiv";
    }
    return "generic";
  }

  function getPublisherSvg(publisher, journal) {
    return PUBLISHER_SVGS[resolvePublisherKey(publisher, journal)] || PUBLISHER_SVGS.generic;
  }

  /**
   * Generate a crisp real scannable SVG QR code for any DOI or URL using vendored qrcode-generator.
   */
  function generateQrSvg(text, cellColor) {
    const payload = (text || "").trim();
    if (!payload) {
      return "";
    }
    const url = payload.startsWith("http://") || payload.startsWith("https://")
      ? payload
      : `https://doi.org/${payload.replace(/^doi:\s*/i, "")}`;

    if (typeof window.qrcode === "function") {
      try {
        const qr = window.qrcode(0, "M");
        qr.addData(url);
        qr.make();
        const count = qr.getModuleCount();
        const quiet = 1;
        const size = count + quiet * 2;
        const rects = [];
        for (let r = 0; r < count; r += 1) {
          for (let c = 0; c < count; c += 1) {
            if (qr.isDark(r, c)) {
              rects.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
            }
          }
        }
        return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="DOI QR Code">
          <rect width="${size}" height="${size}" fill="#ffffff"/>
          <path d="${rects.join("")}" fill="${cellColor || "#1c1b19"}"/>
        </svg>`;
      } catch (_err) {
        // Fallback below if input exceeds QR capacity
      }
    }
    return `<svg viewBox="0 0 21 21" aria-hidden="true"><rect width="21" height="21" fill="#fff"/><rect x="2" y="2" width="5" height="5" fill="#1c1b19"/><rect x="14" y="2" width="5" height="5" fill="#1c1b19"/><rect x="2" y="14" width="5" height="5" fill="#1c1b19"/></svg>`;
  }

  ns.Icons = {
    PUBLISHER_SVGS,
    resolvePublisherKey,
    getPublisherSvg,
    generateQrSvg,
  };
})(window.PaperWall = window.PaperWall || {});
