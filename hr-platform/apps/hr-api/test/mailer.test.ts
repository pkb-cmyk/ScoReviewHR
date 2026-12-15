import { test } from "node:test";
import assert from "node:assert/strict";
import { mailConfig, sendSignInEmail, signInMessage, type FetchLike } from "../src/mailer";
import { RESERVED_SECRET_NAMES } from "../src/integrations/adapters";

const LINK = "https://app.example.test/login/verify#token=abcDEF_123-xyz";
const FROM = "ScoReview <signin@example.test>";

function fakeFetch(status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return new Response("{}", { status });
  };
  return { fn, calls };
}

test("mailConfig needs provider, key and sender, and a known provider", () => {
  assert.equal(mailConfig({}), null);
  assert.equal(mailConfig({ MAIL_PROVIDER: "resend", MAIL_API_KEY: "k" }), null);
  assert.equal(mailConfig({ MAIL_PROVIDER: "resend", MAIL_FROM: FROM }), null);
  assert.equal(mailConfig({ MAIL_PROVIDER: "smtp", MAIL_API_KEY: "k", MAIL_FROM: FROM }), null);
  assert.equal(mailConfig({ MAIL_PROVIDER: " ", MAIL_API_KEY: "k", MAIL_FROM: FROM }), null);
  assert.deepEqual(mailConfig({ MAIL_PROVIDER: " Resend ", MAIL_API_KEY: " k ", MAIL_FROM: FROM }), {
    provider: "resend",
    apiKey: "k",
    from: FROM,
  });
});

test("resend: posts to the Resend API with a bearer key", async () => {
  const { fn, calls } = fakeFetch();
  await sendSignInEmail({ provider: "resend", apiKey: "re_key", from: FROM }, "ama@example.test", LINK, 600, fn);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer re_key");
  const body = JSON.parse(String(calls[0].init.body));
  assert.deepEqual(body.to, ["ama@example.test"]);
  assert.equal(body.from, FROM);
  assert.match(body.text, /abcDEF_123-xyz/);
  assert.match(body.text, /expires in 10 minutes/);
  assert.ok(calls[0].init.signal, "request has a timeout");
});

test("postmark: posts to the Postmark API with the server token header", async () => {
  const { fn, calls } = fakeFetch();
  await sendSignInEmail({ provider: "postmark", apiKey: "pm_token", from: FROM }, "kofi@example.test", LINK, 600, fn);
  assert.equal(calls[0].url, "https://api.postmarkapp.com/email");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers["X-Postmark-Server-Token"], "pm_token");
  assert.equal(headers.Authorization, undefined);
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.To, "kofi@example.test");
  assert.equal(body.From, FROM);
  assert.match(body.HtmlBody, /href="https:\/\/app\.example\.test\/login\/verify#token=abcDEF_123-xyz"/);
});

test("a refused or failed send throws without exposing the link or the recipient", async () => {
  const config = { provider: "resend" as const, apiKey: "k", from: FROM };
  for (const fn of [fakeFetch(422).fn, (async () => { throw new Error(`boom ${LINK}`); }) as FetchLike]) {
    await assert.rejects(
      () => sendSignInEmail(config, "ama@example.test", LINK, 600, fn),
      (err: Error) => !err.message.includes("token") && !err.message.includes("ama@") && /resend/.test(err.message)
    );
  }
});

test("the HTML body escapes the link", () => {
  const { html } = signInMessage('https://x.test/"><script>', 10);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&quot;&gt;&lt;script&gt;/);
});

test("integrations cannot reference the mail key", () => {
  assert.ok(RESERVED_SECRET_NAMES.includes("MAIL_API_KEY"));
});
