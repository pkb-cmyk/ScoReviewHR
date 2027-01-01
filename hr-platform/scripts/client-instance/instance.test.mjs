// Tests for scripts/client-instance/lib.mjs. The database tests run when TEST_DATABASE_URL points at an empty,
// disposable PostgreSQL database (they create and drop their own schemas inside it).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CLIENT_LOGO_PATH,
  LIVE_NAMES,
  assertInstanceName,
  bootstrapCompany,
  loadPeople,
  loadPeopleFile,
  pagesRuntimePatch,
  sourceReplacements,
  applyReplacements,
  frontendBuildEnv,
  hyperdriveOrigin,
  loadInstanceConfig,
  migrateDatabase,
  migrationFiles,
  renderWranglerConfigs,
  resourceNames,
} from "./lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("instance names: reserved and malformed names are refused", () => {
  for (const bad of ["", "live", "prod", "production", "Trial", "1trial", "t", "trial-", "a".repeat(21), "tri al"]) {
    assert.throws(() => assertInstanceName(bad), undefined, bad);
  }
  assert.doesNotThrow(() => assertInstanceName("wami"));
});

test("every resource name carries the suffix and none is a live name", () => {
  const n = resourceNames("wami");
  for (const name of Object.values(n)) {
    assert.ok(name.endsWith("-wami"), name);
    assert.ok(!LIVE_NAMES.includes(name), name);
  }
});

test("the wami config loads and points away from the live site", () => {
  const cfg = loadInstanceConfig(ROOT, "wami");
  assert.equal(cfg.pagesProject, "wami");
  assert.notEqual(cfg.frontendDomain, "bscscoreview.com");
  assert.notEqual(cfg.frontend.enabledModules, "all");
});

test("rendered Worker configs bind only the instance's own resources", () => {
  const cfg = loadInstanceConfig(ROOT, "wami");
  const { api, jobs } = renderWranglerConfigs("wami", cfg, { kvId: "kv123", hyperdriveId: "hd456" });
  const text = JSON.stringify({ api, jobs });
  for (const live of ["\"hr-api\"", "\"hr-jobs\"", "\"hr-jobs-queue\"", "\"scoreview-docs\"", "\"performance-review-workflow\""]) {
    assert.ok(!text.includes(live), `live name ${live} in config`);
  }
  assert.equal(api.name, "hr-api-wami");
  assert.equal(jobs.name, "hr-jobs-wami");
  assert.equal(api.workflows[0].script_name, "hr-jobs-wami");
  assert.equal(jobs.workflows[0].name, api.workflows[0].name);
  assert.equal(api.queues.producers[0].queue, jobs.queues.consumers[0].queue);
  assert.equal(jobs.queues.consumers[0].dead_letter_queue, "hr-jobs-dlq-wami");
  assert.equal(api.vars.FRONTEND_URL, "https://wami.bscscoreview.com");
  assert.equal(api.vars.MAIL_PROVIDER, "resend");
  assert.equal(api.vars.MAGIC_LINK_DEV_LOG, undefined);
  assert.deepEqual(api.routes, [{ pattern: "wami-api.bscscoreview.com", custom_domain: true }]);
  // wami runs on the Workers Free plan (5 cron triggers per account), so one hourly trigger stands in for all four.
  assert.deepEqual(jobs.triggers.crons, ["0 * * * *"]);
  assert.equal(jobs.vars.CRON_MODE, "single");
  const full = renderWranglerConfigs("wami", { ...cfg, singleCron: false }, { kvId: "k", hyperdriveId: "h" }).jobs;
  assert.equal(full.triggers.crons.length, 4);
  assert.equal(full.vars, undefined);
  assert.throws(() => renderWranglerConfigs("wami", cfg, { kvId: "x" }));
});

test("frontend build variables point at the instance API and keep demo login off", () => {
  const env = frontendBuildEnv(loadInstanceConfig(ROOT, "wami"));
  assert.equal(env.NEXT_PUBLIC_API_URL, "https://wami-api.bscscoreview.com");
  assert.equal(env.NEXT_PUBLIC_DEMO_LOGIN, "");
});

test("hyperdriveOrigin splits a Neon URL and refuses incomplete ones", () => {
  assert.deepEqual(hyperdriveOrigin("postgresql://app%40x:p%2Fw@ep-x.eu-west-2.aws.neon.tech/neondb?sslmode=require"), {
    scheme: "postgres",
    host: "ep-x.eu-west-2.aws.neon.tech",
    port: 5432,
    database: "neondb",
    user: "app@x",
    password: "p/w",
  });
  assert.throws(() => hyperdriveOrigin("postgresql://user@host/db"));
  assert.throws(() => hyperdriveOrigin("mysql://u:p@h/db"));
});

const DB = process.env.TEST_DATABASE_URL;

test("database: fresh migrate, idempotent re-run, Senrab sample removed, bootstrap once", { skip: !DB && "TEST_DATABASE_URL not set" }, async () => {
  const { default: postgres } = await import("postgres");
  const admin = postgres(DB, { max: 1, onnotice: () => {} });
  const schema = `instance_test_${Date.now()}`;
  await admin.unsafe(`CREATE SCHEMA ${schema}`);
  const sql = postgres(DB, { max: 1, onnotice: () => {}, connection: { search_path: schema } });
  try {
    const first = await migrateDatabase(sql, ROOT);
    assert.equal(first.length, migrationFiles(ROOT).length);
    assert.deepEqual(await migrateDatabase(sql, ROOT), []);
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM company WHERE id = 'COMP-SENRAB-GH'`;
    assert.equal(n, 0);
    const [{ e }] = await sql`SELECT count(*)::int AS e FROM employees`;
    assert.equal(e, 0);

    const input = { companyName: "Client Ltd", adminEmail: "HR@Client.example", adminFirstName: "Ama", adminLastName: "Mensah" };
    const r = await bootstrapCompany(sql, input);
    assert.equal(r.created, true);
    const [admin1] = await sql`SELECT email, access_role, company_id FROM employees`;
    assert.equal(admin1.email, "hr@client.example");
    assert.equal(admin1.access_role, "hr_admin");
    assert.equal((await bootstrapCompany(sql, input)).created, false, "same email twice adds nobody");
    const second = await bootstrapCompany(sql, { ...input, adminEmail: "other@client.example" });
    assert.equal(second.companyId, r.companyId, "a later admin joins the only company");
    await assert.rejects(() => bootstrapCompany(sql, { ...input, adminEmail: "not-an-email" }));
  } finally {
    await sql.end();
    await admin.unsafe(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});

test("database: refuses a database that has ScoReview tables but no instance ledger", { skip: !DB && "TEST_DATABASE_URL not set" }, async () => {
  const { default: postgres } = await import("postgres");
  const admin = postgres(DB, { max: 1, onnotice: () => {} });
  const schema = `instance_live_${Date.now()}`;
  await admin.unsafe(`CREATE SCHEMA ${schema}; CREATE TABLE ${schema}.companies (id serial primary key)`);
  const sql = postgres(DB, { max: 1, onnotice: () => {}, connection: { search_path: schema } });
  try {
    await assert.rejects(() => migrateDatabase(sql, ROOT), /may be the live database/);
    const [{ t }] = await sql`SELECT count(*)::int AS t FROM information_schema.tables WHERE table_schema = ${schema}`;
    assert.equal(t, 1, "nothing was created");
  } finally {
    await sql.end();
    await admin.unsafe(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});

test("database: adopting a copy keeps its data; keepSampleData keeps the Senrab sample", { skip: !DB && "TEST_DATABASE_URL not set" }, async () => {
  const { default: postgres } = await import("postgres");
  const admin = postgres(DB, { max: 1, onnotice: () => {} });
  const copy = `instance_copy_${Date.now()}`;
  const keep = `instance_keep_${Date.now()}`;
  await admin.unsafe(`CREATE SCHEMA ${copy}; CREATE SCHEMA ${keep}`);
  const a = postgres(DB, { max: 1, onnotice: () => {}, connection: { search_path: copy } });
  const k = postgres(DB, { max: 1, onnotice: () => {}, connection: { search_path: keep } });
  try {
    // A copy made by hand: schema, migrations and data, but no ledger (what a Neon branch of live looks like).
    await migrateDatabase(a, ROOT, () => {}, { keepSampleData: true });
    await a.unsafe("DROP TABLE instance_migrations");
    await a`INSERT INTO companies (name) VALUES ('Sample Co')`;
    await a`INSERT INTO employees (company_id, first_name, last_name, email) SELECT id, 'Kofi', 'Boateng', 'kofi@sample.example' FROM companies`;
    await assert.rejects(() => migrateDatabase(a, ROOT), /may be the live database/);
    const applied = await migrateDatabase(a, ROOT, () => {}, { adoptCopy: true });
    assert.equal(applied.length, migrationFiles(ROOT).length, "every migration re-applies cleanly");
    const [{ people }] = await a`SELECT count(*)::int AS people FROM employees`;
    assert.equal(people, 1, "data kept");
    const [{ senrab }] = await a`SELECT count(*)::int AS senrab FROM company WHERE id = 'COMP-SENRAB-GH'`;
    assert.equal(senrab, 1, "an adopted copy is never stripped");
    assert.deepEqual(await migrateDatabase(a, ROOT), [], "after adoption it is a normal instance database");
    const r = await bootstrapCompany(a, { companyName: "Client", adminEmail: "hr@client.example", adminFirstName: "Ama", adminLastName: "Owusu" });
    assert.equal(r.created, true);

    await migrateDatabase(k, ROOT, () => {}, { keepSampleData: true });
    const [{ kept }] = await k`SELECT count(*)::int AS kept FROM company WHERE id = 'COMP-SENRAB-GH'`;
    assert.equal(kept, 1);
  } finally {
    await a.end();
    await k.end();
    await admin.unsafe(`DROP SCHEMA ${copy} CASCADE; DROP SCHEMA ${keep} CASCADE`);
    await admin.end();
  }
});

test("secrets: trimmed, checked for shape, and never echoed", async () => {
  const { checkSecret } = await import("./cli.mjs");
  const token = "AbCdEf0123456789_-AbCdEf0123456789xyz";
  assert.deepEqual(checkSecret("CLOUDFLARE_API_TOKEN", `  ${token}\n`), { ok: true, value: token });
  const twoLines = checkSecret("CLOUDFLARE_API_TOKEN", `${token}\nsecond-line-value`);
  assert.equal(twoLines.ok, false);
  assert.match(twoLines.problem, /CLOUDFLARE_API_TOKEN contains 2 lines/);
  assert.ok(!twoLines.problem.includes(token) && !twoLines.problem.includes("second-line"), "value not echoed");
  assert.equal(checkSecret("CLOUDFLARE_ACCOUNT_ID", "b9594c4aeac0b2a9c7f72f453b5e0471").ok, true);
  assert.equal(checkSecret("CLOUDFLARE_ACCOUNT_ID", "not-an-id").ok, false);
  assert.equal(checkSecret("DATABASE_URL", "postgresql://u:p@h/db?sslmode=require").ok, true);
  assert.equal(checkSecret("DATABASE_URL", "psql 'postgresql://u:p@h/db'").ok, false);
  assert.equal(checkSecret("MAIL_API_KEY", "re_abc 123").ok, false);
  assert.match(checkSecret("MAIL_API_KEY", "").problem, /not set or is empty/);
});

test("Pages runtime: adds nodejs_compat to a dashboard-made project and leaves a correct one alone", () => {
  const patch = pagesRuntimePatch({ deployment_configs: { production: { compatibility_date: "2024-01-01", compatibility_flags: [] }, preview: {} } });
  assert.deepEqual(patch.deployment_configs.production, { compatibility_date: "2026-11-03", compatibility_flags: ["nodejs_compat"] });
  assert.deepEqual(patch.deployment_configs.preview.compatibility_flags, ["nodejs_compat"]);
  const ok = { compatibility_date: "2026-12-01", compatibility_flags: ["nodejs_compat"] };
  assert.equal(pagesRuntimePatch({ deployment_configs: { production: ok, preview: ok } }), null);
});

test("wami people file: first-name emails at wamiagro.com, everyone reports to the CEO", () => {
  const { people, replaceOthers } = loadPeopleFile(ROOT, "wami");
  assert.equal(replaceOthers, true);
  assert.deepEqual(people.map((p) => p.email), ["caleb@wamiagro.com", "jonah@wamiagro.com", "gordon@wamiagro.com", "portia@wamiagro.com"]);
  assert.equal(people.find((p) => p.first === "Portia").access, "hr_admin");
  assert.ok(people.filter((p) => p.first !== "Caleb").every((p) => p.manager === "Caleb Edwards"));
});

test("database: people load snapshots, adds, keeps HR admins, re-runs cleanly", { skip: !DB && "TEST_DATABASE_URL not set" }, async () => {
  const { default: postgres } = await import("postgres");
  const admin = postgres(DB, { max: 1, onnotice: () => {} });
  const schema = `instance_people_${Date.now()}`;
  await admin.unsafe(`CREATE SCHEMA ${schema}`);
  const sql = postgres(DB, { max: 1, onnotice: () => {}, connection: { search_path: schema } });
  try {
    await migrateDatabase(sql, ROOT);
    const b = await bootstrapCompany(sql, { companyName: "WamiAgro", adminEmail: "admin@client.example", adminFirstName: "Ama", adminLastName: "Admin" });
    await sql`INSERT INTO employees (company_id, first_name, last_name, email) VALUES (${b.companyId}, 'Sample', 'Person', 'sample@client.example')`;
    const list = loadPeopleFile(ROOT, "wami");
    const r = await loadPeople(sql, list, "20261215120000");
    assert.deepEqual(r, { snapshot: "people_snapshot_20261215120000", added: 4, updated: 0, deactivated: 1 });
    const [{ snap }] = await sql`SELECT count(*)::int AS snap FROM people_snapshot_20261215120000_employees`;
    assert.equal(snap, 2, "snapshot holds the people from before the load");
    const active = await sql`SELECT email FROM employees WHERE is_active ORDER BY email`;
    assert.deepEqual(active.map((e) => e.email), ["admin@client.example", "caleb@wamiagro.com", "gordon@wamiagro.com", "jonah@wamiagro.com", "portia@wamiagro.com"]);
    const [{ lines }] = await sql`SELECT count(*)::int AS lines FROM reporting_lines rl JOIN employees m ON m.id = rl.manager_id WHERE m.email = 'caleb@wamiagro.com' AND rl.kind = 'solid'`;
    assert.equal(lines, 3);
    const again = await loadPeople(sql, list, "20261215120500");
    assert.deepEqual([again.added, again.updated, again.deactivated], [0, 4, 0]);
  } finally {
    await sql.end();
    await admin.unsafe(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});

test("wami branding: Wami colours and logo, product name kept, live palette untouched", () => {
  const cfg = loadInstanceConfig(ROOT, "wami");
  const env = frontendBuildEnv(cfg);
  assert.equal(env.NEXT_PUBLIC_ACCENT_PALETTE, "1");
  assert.equal(env.NEXT_PUBLIC_CLIENT_NAME, "WamiAgro");
  assert.equal(env.NEXT_PUBLIC_CLIENT_LOGO, "/brand/client-logo.png");
  assert.equal(env.NEXT_PUBLIC_SIGN_IN_STYLE, "monochrome");
  assert.equal(frontendBuildEnv({ ...cfg, frontend: { ...cfg.frontend, signInStyle: undefined } }).NEXT_PUBLIC_SIGN_IN_STYLE, "");
  const reps = sourceReplacements(cfg);
  const out = applyReplacements(`accent: "#0f5c4d", rail: "#0D3B33", live: "#4338ca", name: "ScoReview HR"`, reps);
  assert.equal(out, `accent: "#466a2c", rail: "#2f4a1d", live: "#4338ca", name: "ScoReview HR"`);
});

test("demo names: full names, split first/last fields and demo emails move together", () => {
  const reps = sourceReplacements(loadInstanceConfig(ROOT, "wami"));
  const src = `{ name: "Jemima Richards", email: "jemima.richards@bscscoreview.com" }
{ id: 3, first: "Jemima", last: "Richards" } { first_name: "Paa Kwesi", last_name: "Barnes" } "Daniel Richards" "Kwame Osei"`;
  assert.equal(
    applyReplacements(src, reps),
    `{ name: "Portia Nyarko", email: "portia.nyarko@bscscoreview.com" }
{ id: 3, first: "Portia", last: "Nyarko" } { first_name: "Caleb", last_name: "Edwards" } "Daniel Richards" "Kwame Osei"`,
  );
  assert.throws(() => sourceReplacements({ frontend: { demoPeople: [{ from: "Jemima", to: "Portia Nyarko" }] } }));
  assert.throws(() => sourceReplacements({ frontend: { brand: { colors: { teal: "#466a2c" } } } }));
});

test("demo company: the main company becomes Wami-Agro; subsidiaries, ids and the vendor credit stay", () => {
  const reps = sourceReplacements(loadInstanceConfig(ROOT, "wami"));
  const same = `{ id: "COMP-SENRAB-UK", name: "Senrab UK Ltd" } { name: "Senrab Namibia" } "Senrab ConsulTech UK" "Senrab ConsulTech Namibia" "Senrab ConsulTech Ghana Hub" 'ScoReviewHR | a Senrab ConsulTech Multi-Framework'`;
  assert.equal(applyReplacements(same, reps), same);
  assert.equal(
    applyReplacements(`{ id: "COMP-SENRAB-GH", name: "Senrab Holdings" } "Company: Senrab ConsulTech (45)" "Senrab ConsulTech's" "Senrab Cycle"`, reps),
    `{ id: "COMP-SENRAB-GH", name: "Wami-Agro" } "Company: Wami-Agro (45)" "Wami-Agro's" "Wami-Agro Cycle"`,
  );
  assert.throws(() => sourceReplacements({ frontend: { demoCompany: { from: [], to: "X" } } }));
});

test("the Pages deploy serves the client's logo as a file instead of passing it to the app, which answers 404", () => {
  const script = readFileSync(resolve(ROOT, "apps", "hr-frontend", "scripts", "deploy-pages-staging.cjs"), "utf8");
  const folder = CLIENT_LOGO_PATH.slice(0, CLIENT_LOGO_PATH.lastIndexOf("/") + 1);
  const excluded = script.slice(script.indexOf("exclude: ["), script.indexOf("]", script.indexOf("exclude: [")));
  assert.ok(excluded.includes(`"${folder}*"`), "in _routes.json");
  assert.ok(script.includes(`startsWith("${folder}")`), "in the worker fallback");
});
