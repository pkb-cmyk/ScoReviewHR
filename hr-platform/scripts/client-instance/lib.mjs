// Building blocks for a separate ScoReviewHR instance on Cloudflare (a client trial, for example).
// Every Cloudflare resource an instance owns carries the instance name as a suffix, so an instance can
// never reuse, or overwrite, the live Workers, queues, buckets or database. See deploy/README.md.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Names the live deployment uses. An instance may never produce one of them. */
export const LIVE_NAMES = Object.freeze([
  "hr-api",
  "hr-jobs",
  "hr-frontend",
  "bscscoreview",
  "bscscoreview-staging",
  "hr-jobs-queue",
  "hr-jobs-dlq",
  "scoreview-docs",
  "performance-review-workflow",
  "hr-db",
]);

const RESERVED_INSTANCES = new Set(["live", "prod", "production", "main", "default", "www"]);
const INSTANCE_RE = /^[a-z][a-z0-9-]{1,19}$/;
const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export const CRONS = Object.freeze(["0 * * * *", "0 6 * * *", "0 8 * * *", "0 9 * * 1"]);

export function assertInstanceName(name) {
  if (typeof name !== "string" || !INSTANCE_RE.test(name) || name.endsWith("-")) {
    throw new Error(`instance name must be 2-20 lowercase letters, digits or dashes, starting with a letter: ${name}`);
  }
  if (RESERVED_INSTANCES.has(name)) throw new Error(`"${name}" is reserved for the live deployment`);
}

/** Resource names for one instance. */
export function resourceNames(instance) {
  assertInstanceName(instance);
  const s = `-${instance}`;
  const names = {
    api: `hr-api${s}`,
    jobs: `hr-jobs${s}`,
    kv: `hr-sessions${s}`,
    bucket: `scoreview-docs${s}`,
    queue: `hr-jobs-queue${s}`,
    dlq: `hr-jobs-dlq${s}`,
    workflow: `performance-review-workflow${s}`,
    hyperdrive: `hr-db${s}`,
  };
  for (const n of Object.values(names)) {
    if (LIVE_NAMES.includes(n)) throw new Error(`refusing a live resource name: ${n}`);
  }
  return names;
}

/** Reads and checks deploy/instances/<instance>.json. */
export function loadInstanceConfig(root, instance) {
  assertInstanceName(instance);
  const cfg = JSON.parse(readFileSync(join(root, "deploy", "instances", `${instance}.json`), "utf8"));
  if (cfg.instance !== instance) throw new Error(`deploy/instances/${instance}.json names instance "${cfg.instance}"`);
  for (const key of ["frontendDomain", "apiDomain"]) {
    if (!DOMAIN_RE.test(String(cfg[key] ?? ""))) throw new Error(`${key} is not a valid host name: ${cfg[key]}`);
  }
  if (cfg.frontendDomain === cfg.apiDomain) throw new Error("frontendDomain and apiDomain must differ");
  if (!/^[a-z0-9][a-z0-9-]{0,57}$/.test(String(cfg.pagesProject ?? ""))) throw new Error("pagesProject is not a valid Pages project name");
  if (LIVE_NAMES.includes(cfg.pagesProject)) throw new Error(`pagesProject "${cfg.pagesProject}" is the live site`);
  for (const live of ["bscscoreview.com", "www.bscscoreview.com"]) {
    if ([cfg.frontendDomain, cfg.apiDomain].includes(live)) throw new Error(`${live} belongs to the live site`);
  }
  if (!["resend", "postmark"].includes(cfg.mail?.provider)) throw new Error("mail.provider must be resend or postmark");
  if (!cfg.mail?.from) throw new Error("mail.from is required");
  if (!cfg.frontend?.enabledModules || cfg.frontend.enabledModules.trim() === "all") {
    throw new Error("frontend.enabledModules must be an explicit list for a client instance, not all");
  }
  const signInStyle = cfg.frontend.signInStyle;
  if (signInStyle !== undefined && signInStyle !== "monochrome") throw new Error(`frontend.signInStyle must be "monochrome" or left out: ${signInStyle}`);
  const logo = cfg.frontend.brand?.logo;
  if (logo !== undefined) {
    if (!/^[a-z0-9-]+\/[a-z0-9-]+\.png$/.test(logo)) throw new Error("frontend.brand.logo must be <folder>/<name>.png under deploy/instances");
    statSync(join(root, "deploy", "instances", logo));
  }
  sourceReplacements(cfg); // validates demoPeople, demoCompany and brand.colors
  return cfg;
}

const COMPAT = { compatibility_date: "2026-11-03", compatibility_flags: ["nodejs_compat"] };

/**
 * Wrangler configs for the API and jobs Workers. The frontend is a Pages project (cfg.pagesProject). `ids` holds the Cloudflare ids looked up or created by
 * provisioning: { kvId, hyperdriveId }. Paths are relative to each app folder, where the files are written.
 */
export function renderWranglerConfigs(instance, cfg, ids) {
  const n = resourceNames(instance);
  if (!ids?.kvId || !ids?.hyperdriveId) throw new Error("kvId and hyperdriveId are required");
  const workflow = { name: n.workflow, binding: "REVIEW_WORKFLOW", class_name: "PerformanceReviewWorkflow" };
  const jobs = {
    name: n.jobs,
    main: "src/index.ts",
    ...COMPAT,
    observability: { enabled: true },
    workers_dev: false,
    hyperdrive: [{ binding: "HYPERDRIVE", id: ids.hyperdriveId }],
    kv_namespaces: [{ binding: "SESSIONS", id: ids.kvId }],
    queues: {
      consumers: [
        { queue: n.queue, max_batch_size: 10, max_batch_timeout: 5, dead_letter_queue: n.dlq, max_retries: 3 },
      ],
    },
    // The jobs Worker hosts the review workflow; the API only starts it (script_name below).
    workflows: [workflow],
    // singleCron: one hourly trigger that runs all four schedules, for accounts on the Workers Free plan (5 cron triggers per account).
    triggers: { crons: cfg.singleCron ? [CRONS[0]] : [...CRONS] },
    ...(cfg.singleCron ? { vars: { CRON_MODE: "single" } } : {}),
  };
  const api = {
    name: n.api,
    main: "src/index.ts",
    ...COMPAT,
    observability: { enabled: true },
    workers_dev: false,
    routes: [{ pattern: cfg.apiDomain, custom_domain: true }],
    hyperdrive: [{ binding: "HYPERDRIVE", id: ids.hyperdriveId }],
    r2_buckets: [{ binding: "DOCS", bucket_name: n.bucket }],
    kv_namespaces: [{ binding: "SESSIONS", id: ids.kvId }],
    queues: { producers: [{ queue: n.queue, binding: "JOBS_QUEUE" }] },
    workflows: [{ ...workflow, script_name: n.jobs }],
    vars: {
      FRONTEND_URL: `https://${cfg.frontendDomain}`,
      MAIL_PROVIDER: cfg.mail.provider,
      MAIL_FROM: cfg.mail.from,
    },
  };
  return { api, jobs };
}

/**
 * The Pages runtime settings the OpenNext worker needs (nodejs_compat and a recent compatibility date). A Pages project made in the dashboard has
 * neither, and the site then answers every page with a bare "Internal Server Error". Returns the PATCH body, or null when both environments are right.
 */
export function pagesRuntimePatch(project) {
  const want = COMPAT.compatibility_date;
  const patch = {};
  for (const envName of ["production", "preview"]) {
    const cur = project?.deployment_configs?.[envName] ?? {};
    const flags = cur.compatibility_flags ?? [];
    if (!flags.includes("nodejs_compat") || !cur.compatibility_date || cur.compatibility_date < want) {
      patch[envName] = {
        compatibility_date: !cur.compatibility_date || cur.compatibility_date < want ? want : cur.compatibility_date,
        compatibility_flags: [...new Set([...flags, ...COMPAT.compatibility_flags])],
      };
    }
  }
  return Object.keys(patch).length ? { deployment_configs: patch } : null;
}

/** Build-time variables for the frontend (Next.js inlines NEXT_PUBLIC_* at build). */
export function frontendBuildEnv(cfg) {
  return {
    NEXT_PUBLIC_API_URL: `https://${cfg.apiDomain}`,
    NEXT_PUBLIC_ENABLED_MODULES: cfg.frontend.enabledModules,
    NEXT_PUBLIC_ENABLED_FEATURES: cfg.frontend.enabledFeatures ?? "",
    NEXT_PUBLIC_SHELL: cfg.frontend.shell ?? "plain",
    NEXT_PUBLIC_DEMO_LOGIN: "",
    NEXT_PUBLIC_ACCENT_PALETTE: cfg.frontend.brand ? "1" : "",
    NEXT_PUBLIC_CLIENT_NAME: cfg.frontend.brand?.clientName ?? "",
    NEXT_PUBLIC_CLIENT_LOGO: cfg.frontend.brand?.logo ? CLIENT_LOGO_PATH : "",
    // "monochrome": sign-in pages in black, white and grey, with the accent on the primary button only.
    NEXT_PUBLIC_SIGN_IN_STYLE: cfg.frontend.signInStyle ?? "",
    // "" follows the calendar (on from 1 December to 6 January); "off" or "christmas" fixes it for this client.
    NEXT_PUBLIC_SEASONAL_THEME: cfg.frontend.seasonalTheme ?? "",
  };
}

/** Where the build copies an instance's logo (under apps/hr-frontend/public). */
export const CLIENT_LOGO_PATH = "/brand/client-logo.png";

const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Text replacements for an instance build of the frontend source: the client's colours in place of the accent palette, and (demoPeople) the client's
 * people in place of sample people on the demo screens, and (demoCompany) the client's name in place of the sample main company, leaving the names in
 * "keep" (its subsidiaries, the vendor's credit) alone. Each entry is [RegExp, replacement]. The build applies them to a copy that is restored after.
 */
export function sourceReplacements(cfg) {
  const reps = [];
  for (const { from, to } of cfg.frontend.demoPeople ?? []) {
    const f = String(from).trim().split(/\s+/);
    const t = String(to).trim().split(/\s+/);
    if (f.length < 2 || t.length < 2) throw new Error(`demoPeople names need a first and last name: ${from} -> ${to}`);
    const [fFirst, fLast, tFirst, tLast] = [f.slice(0, -1).join(" "), f.at(-1), t.slice(0, -1).join(" "), t.at(-1)];
    reps.push([new RegExp(`\\b${escapeRe(f.join(" "))}\\b`, "g"), t.join(" ")]);
    // Split name fields: { first: "Jemima", last: "Richards" } and { first_name: "Jemima", last_name: "Richards" }.
    reps.push([
      new RegExp(`(\\bfirst(?:_?[nN]ame)?\\s*:\\s*["'])${escapeRe(fFirst)}(["']\\s*,\\s*last(?:_?[nN]ame)?\\s*:\\s*["'])${escapeRe(fLast)}(["'])`, "g"),
      `$1${tFirst}$2${tLast}$3`,
    ]);
    const local = (first, last) => `${first.split(" ")[0]}.${last}`.toLowerCase();
    reps.push([new RegExp(`\\b${escapeRe(local(fFirst, fLast))}@`, "gi"), `${local(tFirst, tLast)}@`]);
  }
  const company = cfg.frontend.demoCompany;
  if (company) {
    const { from = [], to = "", keep = [] } = company;
    if (!from.length || !to.trim() || [...from, ...keep].some((n) => !String(n).trim())) throw new Error("demoCompany needs from (a list of names) and to");
    // Kept names are matched first, longest first, so "Senrab" can be renamed without touching "Senrab Namibia".
    const alt = (names) => [...names].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
    const pattern = keep.length ? `\\b(?:(${alt(keep)})|(?:${alt(from)}))\\b` : `\\b()(?:${alt(from)})\\b`;
    reps.push([new RegExp(pattern, "g"), (_match, kept) => kept || to]);
  }
  for (const [from, to] of Object.entries(cfg.frontend.brand?.colors ?? {})) {
    if (!HEX_RE.test(from) || !HEX_RE.test(to)) throw new Error(`brand.colors entries must be #rrggbb: ${from} -> ${to}`);
    reps.push([new RegExp(`${from}(?![0-9a-fA-F])`, "gi"), to]);
  }
  return reps;
}

export function applyReplacements(text, reps) {
  return reps.reduce((acc, [re, to]) => acc.replace(re, to), text);
}

/** Rewrites .ts/.tsx files under dir with the replacements; returns a function that puts every changed file back. */
export function applySourceOverlay(dir, reps) {
  const changed = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name)) {
        const before = readFileSync(p, "utf8");
        const after = applyReplacements(before, reps);
        if (after !== before) {
          changed.push([p, before]);
          writeFileSync(p, after);
        }
      }
    }
  };
  if (reps.length) walk(dir);
  return { files: changed.map(([p]) => p), restore: () => changed.forEach(([p, before]) => writeFileSync(p, before)) };
}

/** Splits a postgres:// URL into Hyperdrive's origin fields. */
export function hyperdriveOrigin(databaseUrl) {
  const u = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(u.protocol)) throw new Error("DATABASE_URL must be a postgres:// URL");
  const database = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!u.hostname || !u.username || !u.password || !database) {
    throw new Error("DATABASE_URL needs host, user, password and database");
  }
  return {
    scheme: "postgres",
    host: u.hostname,
    port: Number(u.port || 5432),
    database,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
  };
}

// ---------------------------------------------------------------------------------------------
// Database: schema, migrations and first admin, for an instance's own (new) database only.
// ---------------------------------------------------------------------------------------------

export const MIGRATIONS_TABLE = "instance_migrations";

export function migrationFiles(root) {
  return readdirSync(join(root, "db", "migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/**
 * Brings an instance database up to date. Returns the migrations applied in this run.
 *
 * - New, empty database: loads db/schema.sql and every migration in order. Unless `keepSampleData` is set,
 *   it then removes the Senrab sample organisation that migration 0024 inserts.
 * - Database this script set up before (has the ledger): applies only the migrations not yet recorded.
 * - Database with ScoReview tables but no ledger: refused, because that is what the live database looks
 *   like. Only with `adoptCopy` (a Neon branch or restore made as a copy for this instance) does it take the
 *   database over: it records a ledger and re-applies every migration (all are idempotent), keeping the data.
 */
export async function migrateDatabase(sql, root, log = () => {}, options = {}) {
  const { adoptCopy = false, keepSampleData = false } = options;
  const [{ ledger }] = await sql`SELECT to_regclass(${MIGRATIONS_TABLE}) IS NOT NULL AS ledger`;
  const [{ app }] = await sql`SELECT to_regclass('companies') IS NOT NULL AS app`;
  if (app && !ledger && !adoptCopy) {
    throw new Error(
      "this database already has ScoReview tables but no instance ledger. It may be the live database; refusing to touch it."
    );
  }
  const fresh = !app && !ledger;
  if (app && !ledger) {
    log("adopting a copied database: recording a ledger and re-applying migrations; data is kept");
    await sql.unsafe(`CREATE TABLE ${MIGRATIONS_TABLE} (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  }
  if (fresh) {
    log("new database: loading db/schema.sql");
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(join(root, "db", "schema.sql"), "utf8"));
      await tx.unsafe(`CREATE TABLE ${MIGRATIONS_TABLE} (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    });
  }
  const done = new Set((await sql.unsafe(`SELECT name FROM ${MIGRATIONS_TABLE}`)).map((r) => r.name));
  const applied = [];
  for (const file of migrationFiles(root)) {
    if (done.has(file)) continue;
    log(`applying ${file}`);
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(join(root, "db", "migrations", file), "utf8"));
      await tx.unsafe(`INSERT INTO ${MIGRATIONS_TABLE} (name) VALUES ($1)`, [file]);
    });
    applied.push(file);
  }
  if (fresh && !keepSampleData) {
    // Migration 0024 seeds a sample "Senrab ConsulTech" organisation. A client instance starts without it.
    await sql.begin(async (tx) => {
      await tx.unsafe("DELETE FROM arch_role");
      await tx.unsafe("DELETE FROM job_family");
      await tx.unsafe("DELETE FROM org_unit");
      await tx.unsafe("DELETE FROM company WHERE id = 'COMP-SENRAB-GH'");
    });
    log("removed the Senrab sample organisation");
  }
  return applied;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Gives the client its first HR admin, once.
 * - Empty database: creates the client company and the admin.
 * - Database with people already (an adopted copy with sample data): adds the admin to the only company,
 *   unless someone with that email already exists. With several companies it does nothing and says so.
 * A re-run never adds a second admin for the same email or changes an existing person.
 */
export async function bootstrapCompany(sql, input) {
  const company = String(input.companyName ?? "").trim();
  const email = String(input.adminEmail ?? "").trim().toLowerCase();
  const first = String(input.adminFirstName ?? "").trim();
  const last = String(input.adminLastName ?? "").trim();
  const country = String(input.country ?? "GH").trim().toUpperCase();
  if (!company || !first || !last) throw new Error("company name and admin first and last name are required");
  if (!EMAIL_RE.test(email)) throw new Error("admin email is not valid");
  if (!/^[A-Z]{2}$/.test(country)) throw new Error("country must be a two-letter code");

  return sql.begin(async (tx) => {
    const [{ count }] = await tx`SELECT count(*)::int AS count FROM employees`;
    if (count === 0) {
      const [c] = await tx`INSERT INTO companies (name, country) VALUES (${company}, ${country}) RETURNING id`;
      const [e] = await tx`
        INSERT INTO employees (company_id, first_name, last_name, email, role, access_role)
        VALUES (${c.id}, ${first}, ${last}, ${email}, 'HR Administrator', 'hr_admin')
        RETURNING id`;
      return { created: true, companyId: c.id, employeeId: e.id };
    }
    const existing = await tx`SELECT id FROM employees WHERE lower(email) = ${email} LIMIT 1`;
    if (existing.length) return { created: false, reason: "a person with that email already exists" };
    const companies = await tx`SELECT id FROM companies WHERE is_active ORDER BY id`;
    if (companies.length !== 1) return { created: false, reason: `expected one company, found ${companies.length}` };
    const [e] = await tx`
      INSERT INTO employees (company_id, first_name, last_name, email, role, access_role)
      VALUES (${companies[0].id}, ${first}, ${last}, ${email}, 'HR Administrator', 'hr_admin')
      RETURNING id`;
    return { created: true, companyId: companies[0].id, employeeId: e.id };
  });
}

/**
 * Reads deploy/instances/<instance>.people.json: { emailDomain, replaceOthers, people: [{ first, last, title, access, manager }] }.
 * Emails are <first name>@<emailDomain> unless a person gives one. `manager` names another person by full name.
 */
export function loadPeopleFile(root, instance) {
  assertInstanceName(instance);
  const file = JSON.parse(readFileSync(join(root, "deploy", "instances", `${instance}.people.json`), "utf8"));
  const domain = String(file.emailDomain ?? "").toLowerCase();
  if (!DOMAIN_RE.test(domain)) throw new Error("emailDomain is not a valid domain");
  const people = (file.people ?? []).map((p) => {
    const first = String(p.first ?? "").trim();
    const last = String(p.last ?? "").trim();
    if (!first || !last) throw new Error("every person needs a first and last name");
    const email = String(p.email ?? `${first.split(/\s+/)[0]}@${domain}`).trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new Error(`email for ${first} ${last} is not valid`);
    const access = p.access ?? "employee";
    if (!["employee", "line_manager", "hr_admin", "hr_director"].includes(access)) throw new Error(`access for ${first} ${last} is not valid`);
    return { first, last, name: `${first} ${last}`, email, title: String(p.title ?? "").trim() || "Employee", access, manager: p.manager ?? null };
  });
  if (!people.length) throw new Error("people is empty");
  const names = new Set(people.map((p) => p.name));
  for (const p of people) if (p.manager && !names.has(p.manager)) throw new Error(`manager "${p.manager}" of ${p.name} is not in the list`);
  if (new Set(people.map((p) => p.email)).size !== people.length) throw new Error("two people share an email");
  return { replaceOthers: file.replaceOthers === true, people };
}

/**
 * Loads people into the only company: snapshots employees and reporting_lines first (tables people_snapshot_<stamp>_*), adds or updates each person
 * by email, sets their solid reporting line, and with replaceOthers marks everyone else inactive except HR admins and directors (so the account that
 * signs in keeps working). Nothing is deleted; README "Undo a people load" restores the snapshot.
 */
export async function loadPeople(sql, { people, replaceOthers }, stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14)) {
  if (!/^\d{14}$/.test(stamp)) throw new Error("bad snapshot stamp");
  return sql.begin(async (tx) => {
    const companies = await tx`SELECT id FROM companies WHERE is_active ORDER BY id`;
    if (companies.length !== 1) throw new Error(`expected one company, found ${companies.length}`);
    const companyId = companies[0].id;
    const snapshot = `people_snapshot_${stamp}`;
    await tx.unsafe(`CREATE TABLE ${snapshot}_employees AS SELECT * FROM employees`);
    await tx.unsafe(`CREATE TABLE ${snapshot}_reporting_lines AS SELECT * FROM reporting_lines`);

    const ids = new Map();
    let added = 0;
    let updated = 0;
    for (const p of people) {
      const [found] = await tx`SELECT id FROM employees WHERE lower(email) = ${p.email} AND company_id = ${companyId}`;
      if (found) {
        await tx`UPDATE employees SET first_name = ${p.first}, last_name = ${p.last}, role = ${p.title}, access_role = ${p.access},
          is_active = true, updated_at = NOW() WHERE id = ${found.id}`;
        ids.set(p.name, found.id);
        updated += 1;
      } else {
        const [e] = await tx`INSERT INTO employees (company_id, first_name, last_name, email, role, access_role)
          VALUES (${companyId}, ${p.first}, ${p.last}, ${p.email}, ${p.title}, ${p.access}) RETURNING id`;
        ids.set(p.name, e.id);
        added += 1;
      }
    }
    for (const p of people) {
      const id = ids.get(p.name);
      await tx`DELETE FROM reporting_lines WHERE employee_id = ${id} AND kind = 'solid'`;
      if (p.manager) {
        await tx`INSERT INTO reporting_lines (company_id, employee_id, manager_id, kind) VALUES (${companyId}, ${id}, ${ids.get(p.manager)}, 'solid')
          ON CONFLICT (employee_id, manager_id) DO UPDATE SET kind = 'solid'`;
      }
    }
    let deactivated = 0;
    if (replaceOthers) {
      const keep = [...ids.values()];
      const r = await tx`UPDATE employees SET is_active = false, updated_at = NOW()
        WHERE company_id = ${companyId} AND is_active AND NOT (id = ANY(${keep}::int[])) AND access_role NOT IN ('hr_admin', 'hr_director')`;
      deactivated = r.count;
    }
    return { snapshot, added, updated, deactivated };
  });
}
