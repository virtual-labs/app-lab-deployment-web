# Deployment: Vercel + Supabase

The app runs as one Vercel project on the Hobby plan: the React build is served
as static files and the Express backend runs as a single function
(`api/index.js` → `backend/app.js`). Data lives in one Supabase project. There
is one GitHub OAuth App, for production.

| Piece | Where |
| --- | --- |
| Frontend | `frontend/` (Create React App), built by Vercel |
| API | `backend/app.js`, served under `/api`, `/auth`, `/healthz` |
| Build | `scripts/vercel-build.sh`: production builds apply migrations, then build the frontend |
| Database schema | `backend/db/migrations/*.sql` |
| One-time import | `backend/scripts/import-from-sheets.js` |
| Backups | `ops/backup/` (runs from a private repository) |

## Deploying

Only production builds run (`ignoreCommand` in `vercel.json` skips preview
builds, because there is one database). Each production build applies any new
database migrations before the site goes live.

**Now: upload from a local folder.**

```bash
npx vercel login
npx vercel link        # once: create or pick the project
npx vercel --prod      # every release, from the branch you want live
```

**Later: connect the GitHub repo** (Vercel > Project > Settings > Git). Set the
Production Branch to `upgrade` until switch-over, then to `main`. Pushes to
that branch deploy by themselves; other branches are skipped.

**Fallback:** if Vercel will not connect to the repo, run the
"Deploy to Vercel (manual fallback)" GitHub Actions workflow.

### Vercel environment variables (Production)

| Name | Value |
| --- | --- |
| `GITHUB_OWNER` | `virtual-labs` |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | the production GitHub OAuth App; callback `https://<project>.vercel.app/callback` |
| `DATABASE_URL` | Supabase transaction pooler (port 6543) |
| `MIGRATION_DATABASE_URL` | Supabase session pooler (port 5432), used by migrations during the build |
| `DATABASE_CA_CERT` | Supabase CA certificate on one line, `\n` between lines |

## Users and roles

Who may sign in, and what they may do, is kept in the `app_users` table and
managed on the **Users** page (admins only, in the page menu). The first admin,
`ravikiran2020`, is added by migration `003_app_users`.

| Role | Can |
| --- | --- |
| Viewer | search labs, read descriptors, see Hosting Info and experiments |
| Deployer | everything a Viewer can, plus add labs, edit descriptors, deploy and revert |
| Admin | everything a Deployer can, plus add users, change roles, turn access off |

The server checks the role on every request, so a change applies at once.
The app always keeps at least one active admin, and an admin cannot remove
themselves. `ALLOWED_GITHUB_USERS` is no longer used and can be deleted from
Vercel.

## Dashboard

The **Dashboard** page (every role; Viewers start on it) shows what is hosted on
Virtual Labs, read from the `labs` table:

- **Summary:** totals, a card per phase, and institute-wise and domain-wise
  tables with labs, experiments and labs per phase. Clicking a phase card or a
  row opens the lab list filtered to it.
- **All labs:** every hosted lab with institute, domain, phase, number of
  experiments (links to the lab's experiment list), last update and version,
  with filters and a CSV download.

- **Financial Year wise summary:** labs and experiments developed per
  financial year (April to March), from 2009-10 to the current year, by each
  lab's **First Hosted Date** (`labs.first_hosted_on`). A new lab gets that
  date automatically the first time it is hosted through the app (a lab with
  no earlier hosting at all); re-hosting or reverting never changes it. Labs
  from before have no date until the team's records are loaded, and are
  counted in a "not recorded yet" row so the total always equals the number
  of hosted labs. Experiments are each lab's current number of experiments,
  counted in the lab's first year.

Phases need no code change: a new value such as `4` or `4-ext` appears as
"Phase 4" or "Phase 4 Extended" with its own card and column.

## Local development

```bash
cd backend && cp .env.example .env   # fill in DATABASE_URL etc.
npm ci && npm run migrate && npm start      # API on http://localhost:5005
cd ../frontend && npm ci && npm start        # site on http://localhost:3000
```

The GitHub OAuth App's callback is the production address, so sign-in works
only on Vercel. To sign in locally, create a second OAuth App with callback
`http://localhost:3000/callback` and put its ID and secret in `backend/.env`.
Locally, use a separate database (a local PostgreSQL), not the live Supabase
project.

## Tests

`cd backend && npm test`. Database tests run when `TEST_DATABASE_URL` points
at an empty PostgreSQL database (CI starts one); otherwise they are skipped.

## Importing the Google Sheet

The import reads two tabs and writes two tables:

| Tab | Table | What goes in |
|---|---|---|
| `GA4 Lab List` (title in row 1, headings in row 2) | `labs` | one row per lab: college, lab name and link, discipline, repo, descriptor, phase, number of experiments |
| `AWS Hosted Labs` (headings in row 1) | `hostings` | every hosting row, the full history |

Each lab's live version (current tag, previous tag, hosting date, requester,
status) comes from its latest row in `AWS Hosted Labs`. Only labs in
`GA4 Lab List` are imported: hosting rows for any other repo (test labs such
as `lab-temp-iiith`) are skipped and listed in the report. From then on the app
updates `labs` and adds a `hostings` row for each hosting or revert.

The easiest route needs no Google setup. In Google Sheets choose
File > Download > Microsoft Excel (.xlsx), save it in `backend/secrets/`
(git-ignored and left out of Vercel uploads), then:

```bash
cd backend
npm install                      # once, for exceljs
npm run migrate
node scripts/import-from-sheets.js --xlsx secrets/lab-deployment-export.xlsx --dry-run
node scripts/import-from-sheets.js --xlsx secrets/lab-deployment-export.xlsx
```

Call the script with `node` as above. In PowerShell, `npm run import:sheets -- ...`
does not work: PowerShell drops the `--`, so the options never reach the script.

Do not export as CSV: a CSV loses the links, and the repo link is how each
row is matched to its lab.

Reading the sheet through the Google API also works: leave out `--xlsx` and
provide `backend/secrets/service-account-secret.json` (shared on the sheet).
`SPREADSHEET_ID`, `SPREADSHEET_RANGE` and `SPREADSHEET_HOSTING_RANGE` in
`.env` override the defaults. Add `--check-github` (with `GITHUB_TOKEN`) to
compare live tags with GitHub.

Read `backend/import-report.json` for problems. Running it again updates labs
and replaces the imported history; hostings recorded by the app are kept. Run
it one last time just before switching over.

## Vercel Hobby plan notes

- Hobby is for personal, non-commercial use; this risk was accepted.
- Only commits credited to the Vercel account owner deploy from a connected
  repo; merge pull requests with a normal merge, not a squash.
- Hobby cron jobs run once a day, so scheduled work uses GitHub Actions.
