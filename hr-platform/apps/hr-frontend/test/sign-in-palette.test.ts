import { test } from "node:test";
import assert from "node:assert/strict";

// The flag is read when the module loads, so it is set before the import.
process.env.NEXT_PUBLIC_SIGN_IN_STYLE = "monochrome";
const { signIn } = await import("../src/components/auth/signInPalette");
const { colors } = await import("../src/design-system/tokens");

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("monochrome sign-in pages: only the primary action carries the accent", () => {
  for (const [name, value] of Object.entries(signIn)) {
    if (name === "action" || value === "none") continue;
    const channels = rgb(value);
    // Cool greys drift a little between channels; anything wider reads as a colour.
    assert.ok(Math.max(...channels) - Math.min(...channels) <= 26, `${name} is not neutral: ${value}`);
  }
  assert.equal(signIn.action, colors.indigoAccent);
});

test("monochrome sign-in pages meet WCAG AA", () => {
  for (const bg of ["#ffffff", signIn.page]) {
    for (const fg of [signIn.title, signIn.body, signIn.muted, signIn.link, signIn.selectedText]) assert.ok(contrast(fg, bg) >= 4.5, `${fg} on ${bg}`);
    assert.ok(contrast(signIn.control, bg) >= 3, `${signIn.control} on ${bg}`);
  }
  for (const bg of [signIn.action, signIn.mark, signIn.selectedAvatar]) assert.ok(contrast("#ffffff", bg) >= 4.5, `white on ${bg}`);
  assert.ok(contrast("#ffffff", "#466a2c") >= 4.5, "white on Wami's accent");
});
