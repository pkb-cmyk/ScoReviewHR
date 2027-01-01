// Per-instance branding, set at build time by scripts/client-instance (see deploy/README.md).
// The product stays "ScoReview HR"; a client instance adds the client's name and logo beside it.

/** True on staging, or when a client instance asks for the accent palette (which its build then recolours). */
export const ACCENT_PALETTE =
  process.env.NEXT_PUBLIC_ACCENT_PALETTE === "1" ||
  (typeof window !== "undefined" && window.location.hostname.includes("staging"));

/** The client's name, e.g. "WamiAgro". Empty on the live site. */
export const CLIENT_NAME = (process.env.NEXT_PUBLIC_CLIENT_NAME ?? "").trim();

/** Path of the client's logo under public/, e.g. "/brand/client-logo.png". Empty on the live site. */
export const CLIENT_LOGO = (process.env.NEXT_PUBLIC_CLIENT_LOGO ?? "").trim();

/** Public pages in black, white and grey, with the accent on the primary button only. Off unless an instance asks for it. */
export const MONOCHROME_SIGN_IN = process.env.NEXT_PUBLIC_SIGN_IN_STYLE === "monochrome";
