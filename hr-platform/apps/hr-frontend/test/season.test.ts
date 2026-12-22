import { test } from "node:test";
import assert from "node:assert/strict";
import { SEASON_HIDE_KEY, isChristmasSeason, isSeasonAvailable, parseSeasonMode, seasonBootScript } from "../src/config/season";

test("the season runs from 1 December to 6 January, both days included", () => {
  const on = [new Date(2026, 11, 1), new Date(2026, 11, 25), new Date(2027, 0, 6, 23, 59)];
  const off = [new Date(2026, 10, 30, 23, 59), new Date(2027, 0, 7), new Date(2027, 6, 1)];
  for (const d of on) assert.equal(isChristmasSeason(d), true, d.toDateString());
  for (const d of off) assert.equal(isChristmasSeason(d), false, d.toDateString());
});

test("the build setting overrides the calendar, and anything unknown follows it", () => {
  const july = new Date(2027, 6, 1);
  const december = new Date(2026, 11, 20);
  assert.equal(isSeasonAvailable(parseSeasonMode("christmas"), july), true);
  assert.equal(isSeasonAvailable(parseSeasonMode(" OFF "), december), false);
  assert.equal(parseSeasonMode(undefined), "auto");
  assert.equal(parseSeasonMode("easter"), "auto");
});

/** Runs the head script against stand-ins for the browser and returns the attribute it set. */
function boot(mode: "auto" | "christmas" | "off", now: Date, storage: { getItem: (k: string) => string | null }) {
  let season: string | null = null;
  const document = { documentElement: { setAttribute: (_: string, v: string) => { season = v; } } };
  class FakeDate extends Date {
    constructor() {
      super(now.getTime());
    }
  }
  new Function("document", "localStorage", "Date", seasonBootScript(mode))(document, storage, FakeDate);
  return season;
}

test("the head script turns the theme on in season and respects a person who hid it", () => {
  const december = new Date(2026, 11, 20);
  const none = { getItem: () => null };
  const hidden = { getItem: (k: string) => (k === SEASON_HIDE_KEY ? "1" : null) };
  const blocked = { getItem: () => { throw new Error("storage blocked"); } };
  assert.equal(boot("auto", december, none), "christmas");
  assert.equal(boot("auto", december, blocked), "christmas");
  assert.equal(boot("auto", december, hidden), null);
  assert.equal(boot("auto", new Date(2027, 1, 1), none), null);
  assert.equal(boot("christmas", new Date(2027, 1, 1), none), "christmas");
  assert.equal(boot("off", december, none), null);
});
