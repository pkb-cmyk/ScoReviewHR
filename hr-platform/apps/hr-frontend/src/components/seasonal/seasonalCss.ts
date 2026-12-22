import { CLIENT_NAME } from "../../config/brand";

// All seasonal styling. Everything is scoped to html[data-season="christmas"], which src/config/season.ts sets, so with
// the theme off these rules match nothing. A client instance keeps its own brand accent; only the decoration is added.

const ON = 'html[data-season="christmas"]';
const svg = (markup: string) => `url("data:image/svg+xml,${encodeURIComponent(markup)}")`;

const BULBS = ["#e5484d", "#f5b83d", "#3fae6a", "#f7f3e8"];
// A wire with four bulbs, repeated along the top of the page.
const LIGHTS = svg(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="26" viewBox="0 0 160 26"><path d="M0 2Q20 12 40 2T80 2T120 2T160 2" transform="translate(0 0)" fill="none" stroke="#2c4a3b" stroke-width="1.5"/>${BULBS.map(
    (c, i) => {
      const x = 20 + i * 40;
      const y = i % 2 === 0 ? 7 : -3;
      return `<g transform="translate(${x} ${Math.max(y, 0)})"><rect x="-2" y="0" width="4" height="4" rx="1" fill="#2c4a3b"/><ellipse cx="0" cy="9" rx="3.6" ry="5.4" fill="${c}"/><ellipse cx="-1.2" cy="7.4" rx="0.9" ry="1.7" fill="#fff" opacity=".65"/></g>`;
    }
  ).join("")}</svg>`
);

const flake = (x: number, y: number, s: number, o: number) =>
  `<g transform="translate(${x} ${y}) scale(${s})" stroke="#fff" stroke-opacity="${o}" stroke-width="1.4" stroke-linecap="round" fill="none">${[0, 60, 120]
    .map((a) => `<path transform="rotate(${a})" d="M0-9V9M-2.6-6.6L0-4L2.6-6.6M-2.6 6.6L0 4L2.6 6.6"/>`)
    .join("")}</g>`;
// Faint snowflakes for the navigation rail. Kept low contrast so the menu text stays easy to read.
const RAIL_SNOW = svg(
  `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="260">${flake(40, 48, 1.1, 0.09)}${flake(176, 30, 0.7, 0.07)}${flake(208, 132, 1.3, 0.08)}${flake(92, 150, 0.8, 0.07)}${flake(30, 226, 0.7, 0.08)}${flake(150, 222, 1, 0.07)}</svg>`
);

export const SEASONAL_CSS = `
html:not([data-season="christmas"]) .xm { display: none !important; }
${ON} { --xm-berry: #a61b29; --xm-pine: #14532d;
${CLIENT_NAME ? "" : "  --season-accent: #14532d; --season-accent-soft: #e8f3ec; --season-rail: #0c3b26;"} }

.xm-pill { display: flex; align-items: center; justify-content: center; gap: 0.5rem; width: fit-content; max-width: 100%; box-sizing: border-box;
  margin: 0 auto 1.35rem; padding: 0.5rem 0.95rem 0.5rem 0.7rem; border-radius: 999px; border: 1px solid #f0c9cc; border-bottom-color: #c3dccb;
  background: linear-gradient(100deg, #ffffff 0%, #fdf1f1 55%, #eef6f0 100%); box-shadow: 0 6px 18px rgba(166, 27, 41, 0.1);
  color: #44423d; font-size: 14px; line-height: 1.35; letter-spacing: -0.005em; text-wrap: balance; }
.xm-pill strong { color: var(--xm-berry); font-weight: 700; }
.xm-pill svg { flex: none; }
.xm-pill-sm { margin: 0; padding: 0.2rem 0.7rem 0.2rem 0.5rem; gap: 0.4rem; font-size: 12px; box-shadow: none; white-space: nowrap; }

.xm-mark { position: relative; }
.xm-hat { position: absolute; top: -13px; right: -11px; pointer-events: none; }

/* The full sidebar clips its brand row, which would cut the hat off. */
${ON} .sc-sidebar :has(> .xm-mark) { overflow: visible !important; }

.xm-lights { height: 26px; background: ${LIGHTS} repeat-x 50% 0 / 160px 26px; pointer-events: none; }
.xm-lights-header { position: absolute; left: 0; right: 0; top: 100%; height: 20px; background-size: 123px 20px; z-index: 1; }

.xm-scene { position: fixed; inset: 0; z-index: 0; overflow: hidden; pointer-events: none;
  background: linear-gradient(180deg, #0a2b22 0%, #14503c 52%, #4d8a72 100%); }
.xm-scene .xm-lights { position: absolute; left: 0; right: 0; top: 0; height: 36px; background-size: 222px 36px; }
.xm-hills { position: absolute; left: 0; bottom: 0; width: 100%; height: min(38vh, 340px); display: block; }
.xm-flake { position: absolute; top: 0; border-radius: 50%; background: #ffffff; transform: translate3d(0, var(--rest), 0);
  animation: xm-fall var(--dur) linear var(--delay) infinite; will-change: transform; }
@keyframes xm-fall {
  from { transform: translate3d(0, -4vh, 0); }
  50% { transform: translate3d(var(--drift), 50vh, 0); }
  to { transform: translate3d(0, 104vh, 0); }
}
@media (prefers-reduced-motion: reduce) { .xm-flake { animation: none !important; } }

.xm-toggle { font: inherit; font-size: 12px; cursor: pointer; border-radius: 999px; padding: 0.35rem 0.85rem; min-height: 28px;
  border: 1px solid #c9c5bb; background: #ffffff; color: #44423d; }
.xm-toggle:hover { background: #f2f1ed; }
.xm-toggle-corner { position: fixed; right: 1rem; bottom: 1rem; z-index: 2; }
@media (max-width: 720px) { .xm-toggle-corner { position: static; display: block; margin: 1rem auto 0; } }

/* Over the scene the page's own backdrop steps aside; the card keeps its solid surface. */
${ON} .xm-over-scene { background-color: transparent !important; }
${ON} main.xm-over-scene { padding-top: 3.25rem !important; }

/* Navigation rails: snowflakes, a berry marker on the open page. Badges and context colours are left alone. */
${ON} .sc-sidebar, ${ON} .ps-nav { background-image: ${RAIL_SNOW}; }
${ON} .sc-sidebar button[aria-current="page"] { background-color: var(--xm-berry) !important; border-left-color: #f5b83d !important; }
/* This menu can mark several entries as open at once (they share a screen), so it gets the gold edge without the red fill. */
${ON} .ps-nav-btn[aria-current="page"] { border-left-color: #f5b83d; }
${ON} .sc-sidebar button[aria-current="page"] svg { stroke: #ffffff; }
${ON} .ps-header { position: relative; }
@media (max-width: 1279px) { .xm-header-pill { display: none !important; } }
@media print { .xm { display: none !important; } }
`;
