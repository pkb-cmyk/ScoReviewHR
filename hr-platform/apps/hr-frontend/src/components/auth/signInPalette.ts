import type { CSSProperties } from "react";
import { MONOCHROME_SIGN_IN } from "../../config/brand";
import { colors, typography } from "../../design-system/tokens";

// Colours of the public pages: /login, /login/verify and the demo persona picker.
//
// The monochrome style (frontend.signInStyle in a client's instance file) keeps everything that is not the primary
// action black, white or grey, so the accent marks one thing only: the primary button. Keyboard focus rings use the
// same accent, and error messages stay red because they report a status. Without it the normal look is unchanged.

const standardAccent = `var(--season-accent, ${colors.indigoAction})`;

const standard = {
  page: colors.bgApp,
  border: colors.border,
  control: colors.border,
  controlStrong: colors.borderStrong,
  title: colors.textPrimary,
  body: colors.textSecondary,
  muted: colors.textMuted,
  mark: `var(--season-accent, ${colors.indigoAccent})`,
  markDeep: `var(--season-accent, ${colors.indigoPrimary})`,
  markShadow: "0 2px 4px rgba(30, 27, 75, 0.2)",
  iconTint: `var(--season-accent-soft, ${colors.indigoSubtle})`,
  icon: standardAccent,
  statusIcon: colors.emeraldDark,
  selectedBorder: standardAccent,
  selectedFill: `var(--season-accent-soft, ${colors.indigoSubtle})`,
  selectedAvatar: standardAccent,
  selectedText: `var(--season-accent, ${colors.indigoDark})`,
  checkbox: standardAccent,
  link: standardAccent,
  action: `var(--season-accent, ${colors.indigoAccent})`,
};

const monochrome: typeof standard = {
  page: "#f5f5f7",
  border: "#e5e7eb",
  control: "#868c98", // 3:1 or better on white, so fields and secondary buttons stay visible
  controlStrong: "#868c98",
  title: "#111111",
  body: "#4b5563",
  muted: "#4b5563",
  mark: "#1f2937",
  markDeep: "#1f2937",
  markShadow: "none",
  iconTint: "#f5f5f7",
  icon: "#1f2937",
  statusIcon: "#6b7280",
  selectedBorder: "#111111",
  selectedFill: "#f5f5f7",
  selectedAvatar: "#1f2937",
  selectedText: "#4b5563",
  checkbox: "#1f2937",
  link: "#4b5563",
  action: colors.indigoAccent,
};

export const signIn = MONOCHROME_SIGN_IN ? monochrome : standard;

/** Put on the page's outer element: focus rings use the accent instead of the app's default blue. */
export const pageVars = (MONOCHROME_SIGN_IN ? { "--color-primary": colors.indigoAccent } : {}) as CSSProperties;

/** Overrides for the headline, its supporting line, the primary button, the secondary button and the client's logo. */
export const focusStyles: Record<"headline" | "support" | "primary" | "secondary" | "logo", CSSProperties> = MONOCHROME_SIGN_IN
  ? {
      headline: { fontSize: "clamp(24px, 6.2vw, 30px)", fontWeight: typography.weights.bold, lineHeight: 1.2, letterSpacing: "-0.02em", margin: "0 0 0.5rem 0" },
      support: { fontSize: typography.sizes.base, margin: "0 0 1.5rem 0" },
      primary: { minHeight: "48px", margin: "0.5rem 0", fontSize: typography.sizes.md, fontWeight: typography.weights.semibold },
      secondary: { color: monochrome.title, borderColor: monochrome.control },
      // Logos come on a white background, so darken only the mark: white stays white.
      logo: { filter: "grayscale(1) invert(1) brightness(2.2) invert(1)" },
    }
  : { headline: {}, support: {}, primary: {}, secondary: {}, logo: {} };
