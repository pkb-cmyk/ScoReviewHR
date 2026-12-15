# Neon Postgres setup (local development)

The hr-platform database runs on Neon Postgres. Only Postgres is managed by Neon. Cloudflare KV, R2, Queues
and Workers stay as they are.

## Project and branches

| Item     | Value                                          |
| -------- | ---------------------------------------------- |
| Project  | `Wami` (`lively-glitter-10095034`)             |
| Org      | `org-fancy-snow-71902505`                      |
| Region   | `aws-us-east-2`, Postgres 18                   |
| Branches | `production` (default), `scoreperf-setup` (dev) |

`production` is treated as live. Never run migrations, seeds or write tests against it. Do that work on
`scoreperf-setup`, or on a new branch made from production with `neon branches create --parent production`.

`scoreperf-setup` holds `db/schema.sql`, every file in `db/migrations/`, and the demo seed
`db/seeds/0025_comprehensive_enterprise_seed.sql`, applied in filename order. Do not run
`db/seeds/user_roles_sample.sql` on Neon: its header says it is for the local `hrcheck` database only.

## One-time setup

```sh
npm i -g neon@latest
neon login                      # once per machine
cd hr-platform
neon init -y --org-id org-fancy-snow-71902505 --project-id lively-glitter-10095034 \
  --branch scoreperf-setup --services postgres
neon deploy                     # applies neon.ts and writes DATABASE_URL / DATABASE_URL_UNPOOLED to .env.local
```

`neon.ts` declares only Postgres plus the branch policy: non-default branches made through `neon checkout`
expire after 7 days.

## Wire the API (apps/hr-api)

The API keeps its existing driver, `postgres` (postgres.js), behind the Cloudflare Hyperdrive binding
(`getSql` in `src/index.ts`). The Neon skill says to keep an app's existing driver, and Hyperdrive supports
postgres.js.

1. Copy `apps/hr-api/wrangler.jsonc.example` to `apps/hr-api/wrangler.jsonc`. It is gitignored.
2. Set `hyperdrive[0].localConnectionString` to the branch's **direct** connection string
   (`DATABASE_URL_UNPOOLED` from `.env.local`, without `channel_binding=require`). For local dev, the KV
   and Hyperdrive ids can be any 32-hex placeholder.
3. Create `apps/hr-api/.dev.vars`. It is gitignored.

   ```
   AUTH_JWT_SECRET=<random, 40+ chars>
   FRONTEND_URL=http://localhost:3000
   MAGIC_LINK_DEV_LOG=1
   ```

4. Run `npm run dev:api`, then `npm run token --workspace=apps/hr-api -- --role hr_director --company <id> --user <id>`.

The legacy `/api/v1/employees` routes read the integer `companies` and `employees` tables. The 0025 seed
fills the newer text-keyed org tables (`COMP-SENRAB-GH`), so a token needs a real `companies` row and an
active employee with `access_role` set. The setup branch has a test tenant for this: company 1, "Neon Setup
Check (test)", with HR director employee 2.

## Never commit

`.env`, `.env.local`, `.dev.vars`, `apps/*/wrangler.jsonc`, `.neon`. All of them are in `.gitignore`.
