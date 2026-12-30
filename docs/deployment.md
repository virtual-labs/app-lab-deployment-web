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
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` | the virtual-labs GitHub App, for the Onboard Lab pages (see below). Mark both **Sensitive** |
| `GITHUB_APP_INSTALLATION_ID` | optional: found automatically from `GITHUB_OWNER` |
| `EXPERIMENT_TEMPLATE_REPO` | optional: defaults to `ph3-exp-template` |
| `LAB_TEMPLATE_REPO` | optional: defaults to `ph3-lab-template` |

## Users and roles

Who may sign in, and what they may do, is kept in the `app_users` table and
managed on the **Users** page (admins only, in the page menu). The first admin,
`ravikiran2020`, is added by migration `003_app_users`.

| Role | Can |
| --- | --- |
| Viewer | the Dashboard (as anyone can) plus each lab's experiment list |
| Reporter | everything a Viewer can, plus edit the **Reported date** on the Labs and Experiments page |
| Deployer | everything a Viewer can, plus Host New Lab, Rehost Lab (edit descriptors) and View Deploy Queue: deploy and revert |
| Admin | everything a Deployer can, plus edit the Reported date, Onboard Lab (create repositories), Reports (onboarding history, hosting history), and Users |

The server checks the role on every request, so a change applies at once.
The app always keeps at least one active admin, and an admin cannot remove
themselves. `ALLOWED_GITHUB_USERS` is no longer used and can be deleted from
Vercel.

## Create Repo (GitHub App for creating repositories)

The **Onboard Lab** pages (admins only; called Create Repo in the code)
create experiment repositories in the
organization from a forum request (an issue in `engineers-forum`). Paste the
list of experiment names, one per line, with the issue link, institute, Lab
Name, topics, and the primary and secondary GitHub handles. The page checks
the whole list first (names, repeats within the list, names already taken),
then creates the repositories one after another, showing each one's result.
One list can hold up to 20 experiments.

Each repository is:

- named `exp-<short-name>-<institute>`; DLBG repositories end in `-dei`
- public, from `ph3-exp-template`, with `main`, `dev` and `testing` branches
- described as `This experiment belongs to <Lab Name> . Full Name: <Experiment Name>`
- given the topics entered (the same for the whole list)
- shared with every listed handle with **write** access (never admin)
- given the website link `https://virtual-labs.github.io/<repository>/` in its About section

GitHub Pages is published from the `gh-pages` branch, which the template's
deployment workflow makes the first time it runs. If the branch is already
there when the repository is created, Pages is switched on straight away.
Otherwise use **Set up Pages** on the repository's row in the history (or
**Set up Pages for N waiting** for all of them) once the workflow has run.
The app only ever switches Pages on, from `gh-pages`, for repositories it
created; it never switches Pages off or sets a custom domain.

When a list is created, the page shows a draft comment for the forum issue:
the experiment names and repository links, and who was given write access.
The app does not post it. **Copy and open the issue** copies the draft and
opens the issue; paste it in the comment box, check it, and choose
**Comment** yourself.

The server builds and checks every name; a repository is never changed or
deleted from the app. Each person can create 30 an hour, and everyone
together 60. Every request, including failures, is kept in the
`repo_requests` table with its issue link (migrations `006` to `008`, and `010` for labs) and
listed on the page.

The calls are made by a GitHub App, not by the signed-in person's token. The
App's private key lives only in Vercel's Production settings; it is never in
the repository, never sent to the browser, and never written to the logs.

### Lab repositories

**Onboard Lab › Lab repository** (also step 1 of Host New Lab) creates a **lab repository** from a
lab hosting request issue (e.g. `engineers-forum` issue 1221):

1. Paste the issue link and choose **Read the issue**. The app reads the issue
   (GitHub App, Issues: Read-only) and fills in the form: Lab Name, Phase
   (`2`, `3` or `3-ext`), Broad Area (suggested from the Discipline),
   Introduction, Objective (bullets become an HTML list), Course alignment
   (the paragraph, then one line per table row), Target audience (lines
   starting with "UG" under UG, the rest under PG) and the experiments table
   (name, repository, tag from `Main/v1.0.0` → `v1.0.0`). The institute comes
   from the experiment repository names.
2. The repository name `lab-<short-name>-<institute>` (DLBG → `dei`) and the
   base address `<initials>-<institute>.vlabs.ac.in` are suggested; both can be
   edited.
3. **Check**: every experiment repository must exist and have the tag given;
   the lab repository name and base address must be free (base addresses of
   hosted labs and of labs created from the app). Anything missing blocks
   creation. The page shows the exact `lab-descriptor.json` (same field order
   as the labs made by hand).
4. **Create lab repository**: public, from `ph3-lab-template`, `main` only,
   described as `This repository contains lab content of <Lab Name> Virtual
   Lab <INSTITUTE>.`; `lab-descriptor.json` is replaced in one commit (the
   template's own copy is not valid JSON). No developer access, topics,
   website, Pages or issue comment. The server repeats every check before
   creating. The request (with the descriptor) is kept in `repo_requests`
   (migration `010`).

Hosting the lab afterwards is unchanged (Host New Lab, then View Deploy Queue).

### One-time setup (an owner of the virtual-labs organization)

1. In GitHub, open the **virtual-labs** organization's **Settings >
   Developer settings > GitHub Apps > New GitHub App**.
   - Name: for example `Virtual Labs Repo Creator`. Homepage URL: the Vercel site.
   - **Webhook**: untick **Active** (the app does not use webhooks).
   - **Repository permissions**: **Administration: Read and write** (create
     repositories, set topics and the website link, invite the developers),
     **Contents: Read and write** (make the `dev` and `testing` branches),
     **Pages: Read and write** (switch on GitHub Pages from `gh-pages`),
     **Issues: Read-only** (read lab hosting requests). **Metadata: Read-only** is added by
     GitHub. Leave every other permission, including all **Organization
     permissions** and **Workflows**, at **No access**.
   - **Where can this GitHub App be installed?**: **Only on this account**.
2. Create it, and note the **App ID** at the top of its page.
3. Under **Private keys**, choose **Generate a private key**. A `.pem` file downloads.
4. **Install App** > **virtual-labs** > **All repositories** (new repositories
   do not exist yet, so the App cannot be limited to a list).
5. In `ph3-exp-template`'s **Settings**, make sure **Template repository** is ticked.
6. In Vercel, **Settings > Environment Variables**, add for **Production only**
   (not Preview or Development), marked **Sensitive**:
   - `GITHUB_APP_ID`: the App ID
   - `GITHUB_APP_PRIVATE_KEY`: the whole text of the `.pem` file, including
     the `-----BEGIN` and `-----END` lines
7. **Delete the `.pem` file** from the computer. `*.pem` is git-ignored, but
   the only copy should be in Vercel. If it is needed again, generate a new key.
8. Redeploy. The Onboard Lab pages then show the form without the
   "not set up yet" notice.

### If the key may have leaked
In the App's settings, delete the private key under **Private keys**: the key
and every token made from it stop working at once. Generate a new one and
put it in Vercel. What the App did is in the organization's **Settings >
Audit log** (filter by the App's name). An org owner can also suspend or
uninstall the App at any time.

## Dashboard and Labs and Experiments

Two pages, under **Dashboard** at the top of the menu (**Summary** and
**Labs and Experiments**; select Dashboard to show or hide them), read from
the `labs` table. **Anyone with the link can see them without signing in**
(read-only, from `GET /api/public/dashboard`, which has no names in it); the
top bar then shows **Sign in with GitHub**. Every other page and API still
needs a sign-in. Viewers and Reporters start on the Summary. Both pages have the same
filters (search, institute, domain, phase), and a filter set on one page
still applies on the other:

- **Summary:** totals, a card per phase, the financial year table, and
  institute-wise and domain-wise tables with labs, experiments and labs per
  phase, all for the labs that match the filters. Clicking a phase card or a
  row opens Labs and Experiments narrowed to it, on top of the filters
  already set.
- **Labs and Experiments:** the same totals (labs hosted, experiments,
  institutes, domains, last hosting) and Labs by phase cards (a card narrows
  the list to that phase), then every hosted lab with institute, domain, phase,
  number of experiments (links to the lab's experiment list; the menu keeps
  this page highlighted there), first hosted, last update, **Reported date**
  and version, with a CSV download of what is shown.
- **Reported date** (`labs.reported_on`): one date per lab. Admins and
  Reporters can set or clear it with the pencil in its cell; it cannot be in
  the future. Who changed it last and when is kept (`reported_by`,
  `reported_updated_at`). Migration `009` filled in starting values: a fixed
  made-up date inside the financial year of each lab's First Hosted Date, to
  be corrected by Reporters.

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
