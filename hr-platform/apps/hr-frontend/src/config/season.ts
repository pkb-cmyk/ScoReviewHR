// Seasonal look (Christmas). The theme only decorates: status, rating and framework colours never change.
//
// It switches itself on from 1 December to 6 January by the reader's own calendar, so nobody has to deploy a change to
// start or end it. NEXT_PUBLIC_SEASONAL_THEME overrides that at build time: "christmas" (always on, for previews) or
// "off" (never). Each person can also hide it for themselves; that choice stays in their browser.

export type SeasonMode = "auto" | "christmas" | "off";

export function parseSeasonMode(raw: string | undefined): SeasonMode {
  const value = (raw ?? "").trim().toLowerCase();
  return value === "christmas" || value === "off" ? value : "auto";
}

export const SEASON_MODE = parseSeasonMode(process.env.NEXT_PUBLIC_SEASONAL_THEME);
export const SEASON_HIDE_KEY = "scoreview_hide_seasonal";
export const SEASON_EVENT = "scoreview:season";

/** 1 December to 6 January inclusive. Self-contained, because the boot script below ships its source to the browser. */
export function isChristmasSeason(date: Date): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 6);
}

/** Whether the theme can be shown at all today, before the person's own choice. */
export function isSeasonAvailable(mode: SeasonMode, date: Date): boolean {
  return mode === "christmas" || (mode === "auto" && isChristmasSeason(date));
}

/**
 * Runs in <head> before the first paint, so the page never flashes from the plain look to the seasonal one.
 * It sets <html data-season="christmas">; every seasonal style hangs off that attribute.
 */
export function seasonBootScript(mode: SeasonMode): string {
  if (mode === "off") return "";
  const available = mode === "christmas" ? "true" : `(${isChristmasSeason.toString()})(new Date())`;
  return `(function(){try{if(!(${available}))return;var hidden=false;try{hidden=localStorage.getItem(${JSON.stringify(SEASON_HIDE_KEY)})==="1"}catch(e){}if(!hidden)document.documentElement.setAttribute("data-season","christmas")}catch(e){}})()`;
}
