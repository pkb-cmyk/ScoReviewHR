"use client";

import React, { useSyncExternalStore } from "react";
import { SEASON_EVENT, SEASON_HIDE_KEY, SEASON_MODE, isSeasonAvailable } from "../../config/season";

// Christmas decoration. Everything here except the toggle carries the "xm" class, which seasonalCss.ts hides unless
// the theme is on, so these can be rendered unconditionally and the server and browser markup always match.

type SeasonState = "unavailable" | "on" | "off";

const readState = (): SeasonState => {
  if (!isSeasonAvailable(SEASON_MODE, new Date())) return "unavailable";
  return document.documentElement.getAttribute("data-season") === "christmas" ? "on" : "off";
};
const subscribe = (onChange: () => void) => {
  window.addEventListener(SEASON_EVENT, onChange);
  return () => window.removeEventListener(SEASON_EVENT, onChange);
};

function setSeasonShown(shown: boolean) {
  if (shown) document.documentElement.setAttribute("data-season", "christmas");
  else document.documentElement.removeAttribute("data-season");
  try {
    if (shown) localStorage.removeItem(SEASON_HIDE_KEY);
    else localStorage.setItem(SEASON_HIDE_KEY, "1");
  } catch {
    // Storage blocked: the choice still holds until the page is reloaded.
  }
  window.dispatchEvent(new Event(SEASON_EVENT));
}

/** Hides or shows the theme for this person. Renders nothing outside the season. */
export const SeasonToggle: React.FC<{ className?: string; role?: string; style?: React.CSSProperties }> = ({ className, role, style }) => {
  const state = useSyncExternalStore<SeasonState>(subscribe, readState, () => "unavailable");
  if (state === "unavailable") return null;
  return (
    <button type="button" role={role} className={className} style={style} onClick={() => setSeasonShown(state !== "on")}>
      {state === "on" ? "Hide Christmas theme" : "Show Christmas theme"}
    </button>
  );
};

const Holly: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size * 0.7} viewBox="0 0 40 28" aria-hidden="true">
    <path d="M19 17C15 17 13 20 9 18C9 15 5 15 3 12C6 11 4 7 1 5C6 6 8 3 11 4C11 8 15 7 16 10C15 13 19 13 19 17Z" fill="#1f7a3f" />
    <path d="M21 17C25 17 27 20 31 18C31 15 35 15 37 12C34 11 36 7 39 5C34 6 32 3 29 4C29 8 25 7 24 10C25 13 21 13 21 17Z" fill="#2b9150" />
    <circle cx="16" cy="19" r="4.2" fill="#c81e2e" />
    <circle cx="24" cy="19" r="4.2" fill="#dc2f3e" />
    <circle cx="20" cy="23.4" r="4.2" fill="#a61b29" />
    <circle cx="14.8" cy="17.6" r="1.1" fill="#fff" opacity=".7" />
    <circle cx="22.8" cy="17.6" r="1.1" fill="#fff" opacity=".7" />
  </svg>
);

/** The greeting pill. `compact` is the short version for the app header. */
export const SeasonGreeting: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className={compact ? "xm xm-pill xm-pill-sm xm-header-pill" : "xm xm-pill"}>
    <Holly size={compact ? 20 : 30} />
    <span>
      <strong>Season&apos;s greetings</strong>
      {!compact && " from the ScoReview team"}
    </span>
  </div>
);

/** Santa hat for the corner of the logo mark. The mark itself needs the "xm-mark" class. */
export const SantaHat: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg className="xm xm-hat" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <path d="M4 21C5 10 12 4 20 5C26 6 29 11 29 17C27 14 24 13 23 14L25 24Z" fill="#c81e2e" />
    <path d="M23 14C24 13 27 14 29 17C28 12 25 9 21 9Z" fill="#8f1420" />
    <rect x="1.5" y="19.5" width="25" height="7" rx="3.5" fill="#fff" stroke="#dcd8cf" strokeWidth=".8" transform="rotate(5 14 23)" />
    <circle cx="28.4" cy="18.6" r="3.2" fill="#fff" stroke="#dcd8cf" strokeWidth=".8" />
  </svg>
);

/** String lights hanging under the app header. The header must be a positioned element. */
export const HeaderLights: React.FC = () => <div className="xm xm-lights xm-lights-header" aria-hidden="true" />;

// Fixed positions, not random ones: the server and the browser must render the same markup.
const FLAKES = Array.from({ length: 42 }, (_, i) => {
  const spread = (i * 61.8034) % 100;
  const size = 3 + ((i * 7) % 5);
  const dur = 14 + ((i * 5) % 13);
  return { left: spread, size, dur, delay: -((i * 3.7) % dur), drift: ((i % 5) - 2) * 14, rest: (i * 37) % 96, opacity: 0.45 + ((i * 3) % 5) * 0.1 };
});

const Pine: React.FC<{ x: number; y: number; s: number; fill: string }> = ({ x, y, s, fill }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-3" y="-8" width="6" height="12" fill="#3b2a1e" />
    <path d="M0-92L20-58H11L28-32H16L35-6H-35L-16-32H-28L-11-58H-20Z" fill={fill} />
    <path d="M0-92L10-75Q4-79 0-73Q-4-79-10-75ZM11-58L20-43Q10-50 2-43Q-8-51-20-43L-11-58ZM16-32L24-20Q12-28 2-20Q-10-29-24-20L-16-32Z" fill="#f4f9f7" />
  </g>
);

/** Full-page winter evening behind a sign-in card. */
export const ChristmasScene: React.FC = () => (
  <div className="xm xm-scene" aria-hidden="true">
    <svg className="xm-hills" viewBox="0 0 1440 340" preserveAspectRatio="xMidYMax slice">
      <path d="M0 190Q240 90 520 170T1010 150T1440 180V340H0Z" fill="#a9cbbd" />
      <Pine x={96} y={176} s={1.05} fill="#1b5e43" />
      <Pine x={1330} y={180} s={1.15} fill="#1b5e43" />
      <Pine x={1210} y={176} s={0.8} fill="#22694c" />
      <path d="M0 240Q330 150 720 230T1440 220V340H0Z" fill="#d8e9e2" />
      <Pine x={210} y={226} s={1.5} fill="#0f4630" />
      <Pine x={330} y={222} s={0.95} fill="#165338" />
      <Pine x={1120} y={240} s={1.25} fill="#0f4630" />
      <Pine x={1255} y={242} s={1.7} fill="#0d3f2b" />
      <path d="M0 290Q360 220 760 282T1440 270V340H0Z" fill="#ffffff" />
    </svg>
    {FLAKES.map((f, i) => (
      <span
        key={i}
        className="xm-flake"
        style={{
          left: `${f.left.toFixed(2)}%`,
          width: f.size,
          height: f.size,
          opacity: Number(f.opacity.toFixed(2)),
          ["--dur" as string]: `${f.dur}s`,
          ["--delay" as string]: `${f.delay.toFixed(1)}s`,
          ["--drift" as string]: `${f.drift}px`,
          ["--rest" as string]: `${f.rest}vh`,
        }}
      />
    ))}
    <div className="xm-lights" />
  </div>
);
