#!/usr/bin/env node
// Sets up and deploys a separate ScoReviewHR instance on Cloudflare from the repository.
//
//   node scripts/client-instance/cli.mjs <command> <instance>
//
// Commands (run from hr-platform/):
//   provision  find or create the instance's KV namespace, R2 bucket, queues and Hyperdrive config
//   migrate    load the schema and migrations into the instance's own database
//   bootstrap  create the client company and its first HR admin (once; skipped if anyone exists)
//   people     load deploy/instances/<instance>.people.json (snapshot first; see README "Undo a people load")
//   deploy     deploy the jobs and API Workers, set their secrets, build and deploy the frontend
//   all        provision, migrate, deploy (bootstrap runs too when ADMIN_EMAIL is set)
//
// Environment: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, DATABASE_URL (the instance's own database),
// MAIL_API_KEY (optional; set on the API when present), and for bootstrap COMPANY_NAME, ADMIN_EMAIL,
// ADMIN_FIRST_NAME, ADMIN_LAST_NAME, COMPANY_COUNTRY (default GH). Nothing here touches the live Workers,
// the live Pages project or the live database: see the guards in lib.mjs.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import {
  bootstrapCompany,
  loadPeople,
  loadPeopleFile,
  frontendBuildEnv,
  hyperdriveOrigin,
  loadInstanceConfig,
  migrateDatabase,
  renderWranglerConfigs,
  resourceNames,
  pagesRuntimePatch,
  applySourceOverlay,
  sourceReplacements,
  CLIENT_LOGO_PATH,
} from "./lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CF_API = "https://api.cloudflare.com/client/v4";

// Secrets are trimmed, then checked for shape. A failure names the secret and the problem, never the value.
const SECRET_SHAPES = {
  CLOUDFLARE_API_TOKEN: [/^\S{20,}$/, "should be one API token, with nothing else on the line"],
  CLOUDFLARE_ACCOUNT_ID: [/^[0-9a-f]{32}$/, "should be the 32-character account ID from the Cloudflare dashboard"],
  MAIL_API_KEY: [/^\S+$/, "should be one API key with no spaces or line breaks"],
  DATABASE_URL: [/^postgres(ql)?:\/\/\S+$/, "should be a single postgres:// connection string"],
};

export function checkSecret(name, raw) {
  const v = String(raw ?? "").trim();
  if (!v) return { ok: false, problem: `${name} is not set or is empty` };
  if (/\s/.test(v)) {
    const lines = v.split(/\r?\n/).filter((l) => l.trim()).length;
    return {
      ok: false,
      problem: `${name} contains ${lines > 1 ? `${lines} lines` : "spaces"}; it ${SECRET_SHAPES[name]?.[1] ?? "should be a single value"}. Re-paste it in the GitHub environment.`,
    };
  }
  const shape = SECRET_SHAPES[name];
  if (shape && !shape[0].test(v)) return { ok: false, problem: `${name} does not look right: it ${shape[1]}.` };
  return { ok: true, value: v };
}

function need(name) {
  const r = checkSecret(name, process.env[name]);
  if (!r.ok) throw new Error(r.problem);
  return r.value;
}

function optional(name) {
  return process.env[name]?.trim() ? need(name) : undefined;
}

async function cf(path, init = {}) {
  const res = await fetch(`${CF_API}/accounts/${need("CLOUDFLARE_ACCOUNT_ID")}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${need("CLOUDFLARE_API_TOKEN")}`, "Content-Type": "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    const msg = (body.errors ?? []).map((e) => `${e.code}: ${e.message}`).join("; ") || `HTTP ${res.status}`;
    throw new Error(`Cloudflare ${init.method ?? "GET"} ${path.split("?")[0]} failed: ${msg}`);
  }
  return body.result;
}

async function provision(instance, cfg) {
  const n = resourceNames(instance);

  const kvs = await cf("/storage/kv/namespaces?per_page=100");
  let kv = kvs.find((k) => k.title === n.kv);
  if (!kv) kv = await cf("/storage/kv/namespaces", { method: "POST", body: JSON.stringify({ title: n.kv }) });
  console.log(`KV namespace ${n.kv}: ${kv.id}`);

  const buckets = (await cf("/r2/buckets?per_page=1000")).buckets ?? [];
  if (!buckets.some((b) => b.name === n.bucket)) {
    await cf("/r2/buckets", {
      method: "POST",
      body: JSON.stringify({ name: n.bucket, ...(cfg.r2LocationHint ? { locationHint: cfg.r2LocationHint } : {}) }),
    });
  }
  console.log(`R2 bucket ${n.bucket}: ready`);

  const queues = await cf("/queues?per_page=100");
  for (const q of [n.queue, n.dlq]) {
    if (!queues.some((x) => x.queue_name === q)) {
      await cf("/queues", { method: "POST", body: JSON.stringify({ queue_name: q }) });
    }
    console.log(`Queue ${q}: ready`);
  }

  const origin = hyperdriveOrigin(need("DATABASE_URL"));
  const configs = await cf("/hyperdrive/configs");
  let hd = configs.find((h) => h.name === n.hyperdrive);
  const body = JSON.stringify({ name: n.hyperdrive, origin });
  hd = hd
    ? await cf(`/hyperdrive/configs/${hd.id}`, { method: "PUT", body })
    : await cf("/hyperdrive/configs", { method: "POST", body });
  console.log(`Hyperdrive ${n.hyperdrive}: ${hd.id} -> ${origin.host}/${origin.database}`);

  return { kvId: kv.id, hyperdriveId: hd.id };
}

async function withDb(fn) {
  const sql = postgres(need("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// ADOPT_COPIED_DATABASE must be exactly this sentence: taking over a database with existing data is only
// for a copy (Neon branch or restore) made for this instance, never the live database itself.
const ADOPT_CONFIRMATION = "this is a copy made for this instance";

const migrate = (cfg) =>
  withDb(async (sql) => {
    const adoptRaw = (process.env.ADOPT_COPIED_DATABASE ?? "").trim();
    if (adoptRaw && adoptRaw !== ADOPT_CONFIRMATION) {
      throw new Error(`ADOPT_COPIED_DATABASE must be exactly "${ADOPT_CONFIRMATION}"`);
    }
    const applied = await migrateDatabase(sql, ROOT, (m) => console.log(m), {
      adoptCopy: adoptRaw === ADOPT_CONFIRMATION,
      keepSampleData: cfg.keepSampleData === true,
    });
    console.log(applied.length ? `applied ${applied.length} migration(s)` : "database is up to date");
  });

const bootstrap = () =>
  withDb(async (sql) => {
    const r = await bootstrapCompany(sql, {
      companyName: need("COMPANY_NAME"),
      adminEmail: need("ADMIN_EMAIL"),
      adminFirstName: need("ADMIN_FIRST_NAME"),
      adminLastName: need("ADMIN_LAST_NAME"),
      country: process.env.COMPANY_COUNTRY || "GH",
    });
    console.log(r.created ? `HR admin ${r.employeeId} added to company ${r.companyId}` : `no admin added: ${r.reason}`);
  });

function run(cmd, args, opts = {}) {
  execFileSync(cmd, args, { stdio: ["pipe", "inherit", "inherit"], ...opts });
}

function wranglerSecretNames(appDir, configFile) {
  try {
    const out = execFileSync("npx", ["wrangler", "secret", "list", "-c", configFile], {
      cwd: appDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    });
    const start = out.indexOf("[");
    return start >= 0 ? JSON.parse(out.slice(start)).map((s) => s.name) : [];
  } catch {
    return [];
  }
}

function putSecret(appDir, configFile, name, value) {
  run("npx", ["wrangler", "secret", "put", name, "-c", configFile], { cwd: appDir, input: value });
}

async function deploy(instance, cfg, ids) {
  const n = resourceNames(instance);
  const configs = renderWranglerConfigs(instance, cfg, ids);
  const file = `wrangler.instance.${instance}.jsonc`;
  const apps = { jobs: join(ROOT, "apps", "hr-jobs"), api: join(ROOT, "apps", "hr-api") };
  for (const key of ["jobs", "api"]) {
    writeFileSync(join(apps[key], file), `// Generated by scripts/client-instance/cli.mjs; do not edit or commit.\n${JSON.stringify(configs[key], null, 2)}\n`);
  }

  // Jobs first: it hosts the review workflow that the API binds to.
  run("npx", ["wrangler", "deploy", "--minify", "-c", file], { cwd: apps.jobs });
  run("npx", ["wrangler", "deploy", "--minify", "-c", file], { cwd: apps.api });

  const secrets = wranglerSecretNames(apps.api, file);
  if (!secrets.includes("AUTH_JWT_SECRET")) {
    // Generated once per instance and never shown; tokens from another instance can't verify here.
    putSecret(apps.api, file, "AUTH_JWT_SECRET", randomBytes(48).toString("base64url"));
  }
  const mailKey = optional("MAIL_API_KEY");
  if (mailKey) putSecret(apps.api, file, "MAIL_API_KEY", mailKey);
  else if (!secrets.includes("MAIL_API_KEY")) console.warn("MAIL_API_KEY is not set: sign-in emails will not send.");

  // The frontend is the Pages project, built with this instance's API address inlined.
  const project = await cf(`/pages/projects/${cfg.pagesProject}`);
  const runtime = pagesRuntimePatch(project);
  if (runtime) {
    await cf(`/pages/projects/${cfg.pagesProject}`, { method: "PATCH", body: JSON.stringify(runtime) });
    console.log(`Pages project ${cfg.pagesProject}: set nodejs_compat and compatibility date for ${Object.keys(runtime.deployment_configs).join(" and ")}.`);
  }
  const git = project.source?.config;
  if (git && git.production_deployments_enabled !== false) {
    console.warn(`Pages project ${cfg.pagesProject} is connected to Git with automatic production builds on; a Git build can replace this deploy. Pause automatic deployments in its settings.`);
  }
  const env = { ...process.env, ...frontendBuildEnv(cfg), PAGES_PROJECT: cfg.pagesProject, PAGES_BRANCH: project.production_branch || "main" };
  const fe = join(ROOT, "apps", "hr-frontend");
  // Instance branding and demo names are applied to the checkout for this build only, then put back.
  const overlay = applySourceOverlay(join(fe, "src"), sourceReplacements(cfg));
  if (overlay.files.length) console.log(`Branding: ${overlay.files.length} frontend source files adjusted for ${instance} (restored after the build).`);
  const logoDest = join(fe, "public", CLIENT_LOGO_PATH);
  if (cfg.frontend.brand?.logo) {
    mkdirSync(dirname(logoDest), { recursive: true });
    copyFileSync(join(ROOT, "deploy", "instances", cfg.frontend.brand.logo), logoDest);
  }
  try {
    run("npx", ["opennextjs-cloudflare", "build"], { cwd: fe, env });
    run("node", ["scripts/deploy-pages-staging.cjs"], { cwd: fe, env });
  } finally {
    overlay.restore();
    rmSync(logoDest, { force: true });
  }

  console.log(`\nDeployed ${n.api}, ${n.jobs} and Pages project ${cfg.pagesProject}.`);
  console.log(`Frontend: https://${cfg.frontendDomain}  API: https://${cfg.apiDomain}`);
}

async function main() {
  const [command, instance] = process.argv.slice(2);
  if (!command || !instance) {
    console.error("usage: node scripts/client-instance/cli.mjs <provision|migrate|bootstrap|people|deploy|all> <instance>");
    process.exit(2);
  }
  const cfg = loadInstanceConfig(ROOT, instance);
  // Check every secret the command uses before doing anything, and report all problems at once.
  const needs = {
    provision: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "DATABASE_URL"],
    migrate: ["DATABASE_URL"],
    bootstrap: ["DATABASE_URL"],
    people: ["DATABASE_URL"],
    deploy: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "DATABASE_URL"],
    all: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "DATABASE_URL"],
  }[command] ?? [];
  const problems = needs.map((n) => checkSecret(n, process.env[n])).filter((r) => !r.ok).map((r) => r.problem);
  if (["deploy", "all"].includes(command) && process.env.MAIL_API_KEY?.trim()) {
    const m = checkSecret("MAIL_API_KEY", process.env.MAIL_API_KEY);
    if (!m.ok) problems.push(m.problem);
  }
  if (problems.length) throw new Error(`Secrets to fix:\n- ${problems.join("\n- ")}`);
  switch (command) {
    case "provision":
      await provision(instance, cfg);
      break;
    case "migrate":
      await migrate(cfg);
      break;
    case "people": {
      const list = loadPeopleFile(ROOT, instance);
      const sql = postgres(need("DATABASE_URL"), { max: 1, onnotice: () => {} });
      try {
        const r = await loadPeople(sql, list);
        console.log(`People: ${r.added} added, ${r.updated} updated, ${r.deactivated} others marked inactive. Snapshot tables: ${r.snapshot}_employees and ${r.snapshot}_reporting_lines.`);
      } finally {
        await sql.end({ timeout: 5 });
      }
      break;
    }
    case "bootstrap":
      await bootstrap();
      break;
    case "deploy":
      await deploy(instance, cfg, await provision(instance, cfg));
      break;
    case "all": {
      const ids = await provision(instance, cfg);
      await migrate(cfg);
      if (process.env.ADMIN_EMAIL) await bootstrap();
      await deploy(instance, cfg, ids);
      break;
    }
    default:
      throw new Error(`unknown command ${command}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
