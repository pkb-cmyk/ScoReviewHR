# Separate instances (client trials)

A client instance is a full, separate copy of ScoReviewHR on Cloudflare: its own database, Workers, file bucket, sign-in store, queues and secrets. It is deployed from this repository by the **Deploy client instance** GitHub Action (`.github/workflows/deploy-instance.yml`), which runs `scripts/client-instance/cli.mjs`.

The first instance is `wami` (`deploy/instances/wami.json`): frontend at `wami.bscscoreview.com` (Pages project `wami`), API at `wami-api.bscscoreview.com`.

## What an instance owns

| Piece | Name for `wami` |
| --- | --- |
| Database | Neon project Wami, branch `wami` from `scoreperf-setup` (connection string in the `DATABASE_URL` secret) |
| Hyperdrive | `hr-db-wami` |
| API Worker | `hr-api-wami`, custom domain `wami-api.bscscoreview.com` |
| Jobs Worker | `hr-jobs-wami`, with the 4 scheduled jobs and the review workflow `performance-review-workflow-wami` |
| Queues | `hr-jobs-queue-wami`, dead-letter `hr-jobs-dlq-wami` |
| KV namespace | `hr-sessions-wami` |
| R2 bucket | `scoreview-docs-wami` |
| Frontend | Pages project `wami`, built with `NEXT_PUBLIC_API_URL=https://wami-api.bscscoreview.com` |
| Signing secret | `AUTH_JWT_SECRET`, generated on first deploy, never shared with the live API |

## Safety guards

- Instance names `live`, `prod`, `production`, `main`, `default` and `www` are refused, and every generated name must differ from the live ones (`hr-api`, `hr-jobs`, `bscscoreview`, `scoreview-docs`, and so on).
- The live domains `bscscoreview.com` and `www.bscscoreview.com` and the Pages projects `bscscoreview` and `bscscoreview-staging` are refused as targets.
- `migrate` refuses any database that already has ScoReview tables but no `instance_migrations` ledger, which is what the live database looks like. It can only set up a new, empty database, or update one it set up itself.
- `migrate` takes over an existing database only when told it is a copy (`ADOPT_COPIED_DATABASE`, the exact sentence above). It then keeps all data and re-applies every migration, which are idempotent.
- On a new database it removes the sample "Senrab ConsulTech" organisation from migration 0024, unless the instance sets `keepSampleData`. `bootstrap` adds one HR admin per email: with an empty database it also creates the client company; with existing people it joins the only company.
- The module list must be explicit (never `all`), so sample-data screens stay hidden. Demo login stays off.

## One-time setup (owner)

1. **Neon database.** `wami` uses the dedicated Neon project **Wami** (`lively-glitter-10095034`, AWS US East). Its `scoreperf-setup` branch already has the schema, all migrations and the demo seed; `production` there is empty.
   - Create a branch `wami` from `scoreperf-setup` (or use `scoreperf-setup` itself) and copy its **direct** connection string, not the `-pooler` one: Hyperdrive does the pooling.
   - Because that branch already has tables, fill the workflow field *adopt copied database* on the first run with exactly `this is a copy made for this instance`. The script then records its ledger, re-applies the migrations (they are idempotent) and keeps the data.
   - The demo seed fills the newer org tables (`company`, `org_unit`, `position`, `employment`) but not `companies` and `employees`, which the API and sign-in read. So the app starts with no people: the first run's *bootstrap* creates the client company and its HR admin there, and more people are added in the app or loaded from the employee data later.
   - Never paste a connection string for the live database: the script refuses a database it did not set up unless you confirm it is a copy.
   - Data location: US East. Confirm this suits the client before real employee data goes in, or move the project to a European region.

2. **Cloudflare API token** (My Profile > API Tokens > Create custom token):
   - Account: Workers Scripts Edit, Workers KV Storage Edit, Workers R2 Storage Edit, Queues Edit, Hyperdrive Edit, Cloudflare Pages Edit, Account Settings Read.
   - Zone `bscscoreview.com`: Zone Read, DNS Edit, Workers Routes Edit.
3. **Resend:** confirm `bscscoreview.com` is a verified sending domain, then create a new API key with sending access for `wami`. Use a new key per instance so one can be revoked without touching the others.
4. **GitHub:** Settings > Environments > New environment `wami`, with secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` and `MAIL_API_KEY`. Adding yourself as a required reviewer makes every deploy wait for your approval.
5. **Pages project `wami`:** must already exist with the custom domain `wami.bscscoreview.com`. The deploy reads its production branch and uploads to it.

## Deploy

Actions > Deploy client instance > Run workflow, on `main-custom`:

- First run: instance `wami`, command `all`, the *adopt copied database* sentence if `DATABASE_URL` is a branch copy, plus the client company name and the first HR admin's name and work email.
- Later releases: command `deploy` (and `migrate` when a release adds migrations; `all` does both).

Then open `https://wami.bscscoreview.com`, enter the admin's email and use the link that arrives. The HR admin adds leave types, people and review cycles from inside the app.

Locally, the same commands run with those secrets as environment variables: `node scripts/client-instance/cli.mjs all wami` from `hr-platform/`. Tests: `node --test scripts/client-instance/instance.test.mjs` (set `TEST_DATABASE_URL` to an empty, disposable PostgreSQL database to include the database tests).

### Branding and demo names

`frontend.brand` in the instance file gives the client's name, logo (a PNG under `deploy/instances/`) and a colour map. The deploy builds with the accent palette and swaps each mapped colour, so the live site's colours never change. `frontend.demoPeople` renames sample people on the demo screens (full names, split first/last fields and demo emails). `frontend.demoCompany` renames the sample main company to `to` wherever a name in `from` appears, except inside the names in `keep` (its subsidiaries and the vendor's credit). All of these are applied to the checkout only for the build and put back afterwards. The product name stays "ScoReview HR".

### Christmas theme

Every site, client instances included, shows a Christmas look (sign-in pages, header and navigation) from 1 December to 6 January, by the reader's own calendar. Each person can hide it from the sign-in page or their profile menu. To keep a client's site plain all year, set `frontend.seasonalTheme` to `"off"` in its instance file and deploy; `"christmas"` keeps it on for a preview. The live site uses the build variable `NEXT_PUBLIC_SEASONAL_THEME` with the same values. A client instance keeps its own brand colours.

Set `frontend.signInStyle` to `"monochrome"` to show a client's public pages (`/login`, `/login/verify` and the demo persona picker) in black, white and grey, with the client's accent on the primary button only. The client's logo is drawn in dark grey there (it needs a white or transparent background). The Christmas look still shows on those pages in season, unless `frontend.seasonalTheme` is `"off"`. The app behind sign-in is not affected. Leave it out for the normal look.

### Cron triggers and the Workers Free plan

The Free plan allows 5 cron triggers per account, and the live jobs Worker already uses some of them. An instance with `"singleCron": true` (wami has it) registers one hourly trigger and sets `CRON_MODE=single`; that trigger runs the hourly scanners every hour, celebrations at 06:00 UTC, the daily digest at 08:00 and the weekly digest at 09:00 on Mondays, the same times as the four separate triggers. On Workers Paid you can drop the flag and get four triggers. A re-run is safe: provisioning finds what exists, the migration ledger skips applied migrations, and bootstrap refuses an email that already exists.

### Load the client's people

`deploy/instances/<instance>.people.json` lists the people: name, job title, access role and manager. Emails are `<first name>@emailDomain` unless a person has their own `email`. Run the Action with command `people`. It first copies `employees` and `reporting_lines` into the tables `people_snapshot_<UTC timestamp>_employees` and `people_snapshot_<UTC timestamp>_reporting_lines`. It then adds each person, or updates them if their email already exists, and sets their reporting line. With `replaceOthers` it also marks everyone else inactive, except HR admins and directors. Nothing is deleted, and re-running the load is safe.

Undo a people load (Neon SQL editor, on the instance's database only; the stamp is printed in the Action log):

```sql
BEGIN;
UPDATE employees e SET is_active = s.is_active, first_name = s.first_name, last_name = s.last_name, role = s.role, access_role = s.access_role
  FROM people_snapshot_<stamp>_employees s WHERE s.id = e.id;
DELETE FROM reporting_lines;
INSERT INTO reporting_lines SELECT * FROM people_snapshot_<stamp>_reporting_lines;
DELETE FROM employees WHERE id NOT IN (SELECT id FROM people_snapshot_<stamp>_employees);
COMMIT;
```

## End of a trial

There is no automated teardown, on purpose. Delete in this order: the Pages project `wami`, the Workers `hr-api-wami` and `hr-jobs-wami`, the queues, the KV namespace, the R2 bucket (empty it first), the Hyperdrive config, the Neon project, the Resend key, and the GitHub environment. Record the date and who did it, as the trial agreement requires.
