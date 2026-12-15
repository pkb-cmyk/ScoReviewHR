// Sends the magic-link sign-in email through a transactional mail provider's HTTPS API.
// Workers cannot open SMTP connections, so only providers with an HTTP send API are supported.
// Configuration (Worker vars and secrets, `.dev.vars` locally):
//   MAIL_PROVIDER  "resend" | "postmark"
//   MAIL_API_KEY   provider API key or server token (secret: `wrangler secret put MAIL_API_KEY`)
//   MAIL_FROM      verified sender, e.g. "ScoReview <signin@hr.example.com>"
// Missing or invalid settings fail closed: no email is sent and the link is never logged.

export const MAIL_PROVIDERS = ["resend", "postmark"] as const;
export type MailProvider = (typeof MAIL_PROVIDERS)[number];

export interface MailEnv {
  MAIL_PROVIDER?: string;
  MAIL_API_KEY?: string;
  MAIL_FROM?: string;
}

export interface MailConfig {
  provider: MailProvider;
  apiKey: string;
  from: string;
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const SEND_TIMEOUT_MS = 10_000;
const PROVIDER_URLS: Record<MailProvider, string> = {
  resend: "https://api.resend.com/emails",
  postmark: "https://api.postmarkapp.com/email",
};

/** Returns the mail settings, or null when any is missing or the provider is unknown. */
export function mailConfig(env: MailEnv): MailConfig | null {
  const provider = env.MAIL_PROVIDER?.trim().toLowerCase();
  const apiKey = env.MAIL_API_KEY?.trim();
  const from = env.MAIL_FROM?.trim();
  if (!provider || !apiKey || !from) return null;
  if (!(MAIL_PROVIDERS as readonly string[]).includes(provider)) return null;
  return { provider: provider as MailProvider, apiKey, from };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function signInMessage(link: string, ttlMinutes: number) {
  const subject = "Your ScoReview sign-in link";
  const text =
    `Use this link to sign in to ScoReview:\n\n${link}\n\n` +
    `The link works once and expires in ${ttlMinutes} minutes. ` +
    `If you did not ask to sign in, you can ignore this email.`;
  const safe = escapeHtml(link);
  const html =
    `<p>Use this link to sign in to ScoReview:</p>` +
    `<p><a href="${safe}">Sign in to ScoReview</a></p>` +
    `<p>The link works once and expires in ${ttlMinutes} minutes. ` +
    `If you did not ask to sign in, you can ignore this email.</p>`;
  return { subject, text, html };
}

function requestFor(config: MailConfig, to: string, msg: ReturnType<typeof signInMessage>): RequestInit {
  if (config.provider === "resend") {
    return {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.from, to: [to], subject: msg.subject, text: msg.text, html: msg.html }),
    };
  }
  return {
    method: "POST",
    headers: {
      "X-Postmark-Server-Token": config.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      From: config.from,
      To: to,
      Subject: msg.subject,
      TextBody: msg.text,
      HtmlBody: msg.html,
      MessageStream: "outbound",
    }),
  };
}

/**
 * Sends one sign-in email. Throws on any failure; error messages carry the provider and HTTP status
 * only, never the link or the recipient, because callers log them.
 */
export async function sendSignInEmail(
  config: MailConfig,
  to: string,
  link: string,
  ttlSeconds: number,
  fetchFn: FetchLike = fetch
): Promise<void> {
  const msg = signInMessage(link, Math.round(ttlSeconds / 60));
  const init = { ...requestFor(config, to, msg), signal: AbortSignal.timeout(SEND_TIMEOUT_MS) };
  let res: Response;
  try {
    res = await fetchFn(PROVIDER_URLS[config.provider], init);
  } catch {
    throw new Error(`mail provider ${config.provider} unreachable`);
  }
  if (!res.ok) throw new Error(`mail provider ${config.provider} refused the message (HTTP ${res.status})`);
}
