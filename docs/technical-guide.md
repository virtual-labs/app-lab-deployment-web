# Lab Deployment Tool: Technical Guide

This guide is for developers who maintain or extend the Lab Deployment tool
(`app-lab-deployment-web`). It covers the architecture, code layout, data
model, API, GitHub integrations, configuration, local development, testing
and deployment.

For how to use the app, see the [User Guide](./user-guide.md). Step-by-step
setup of Vercel, Supabase and the GitHub App is in
[deployment.md](./deployment.md).

> **No secrets in this document.** Settings are named here but their values
> never are. Real values live only in the hosting provider's settings and in
> a local, git-ignored `backend/.env`. Never commit them, paste them into
> issues or docs, or print them in logs.

## Contents

1. [Overview](#1-overview)
2. [Architecture](#2-architecture)
3. [Repository layout](#3-repository-layout)
4. [Authentication and roles](#4-authentication-and-roles)
5. [Database](#5-database)
6. [API reference](#6-api-reference)
7. [Deploying a lab: how it works](#7-deploying-a-lab-how-it-works)
8. [Onboard Lab (Create Repo): how it works](#8-onboard-lab-create-repo-how-it-works)
9. [Dashboard: how the figures are worked out](#9-dashboard-how-the-figures-are-worked-out)
10. [Frontend structure](#10-frontend-structure)
11. [Configuration](#11-configuration)
12. [Local development](#12-local-development)
13. [Tests](#13-tests)
14. [Build and deployment](#14-build-and-deployment)
15. [Backups](#15-backups)
16. [Security practices](#16-security-practices)
17. [Common changes: how to](#17-common-changes-how-to)
18. [Troubleshooting](#18-troubleshooting)

---

## 1. Overview

The tool lets Virtual Labs staff:

- browse hosted labs and experiments (dashboards)
- view and edit lab descriptors
- deploy labs through each lab repository's GitHub Actions workflow, tag
  releases and record every hosting
- create experiment and lab repositories from templates
- manage users and roles

| Part | Technology |
|---|---|
| Frontend | React (Create React App), Tailwind CSS plus `css/theme.css`, `react-data-table-component`, `jsoneditor-react`, `ajv` |
| Backend | Node.js 24, Express, `@octokit/rest`, `pg`, `passport-github2` (OAuth), `express-async-errors` |
| Database | PostgreSQL (hosted on Supabase) |
| Hosting | Vercel: static frontend plus one serverless function for the API |
| Sign-in | GitHub OAuth App |
| Repository automation | A GitHub App installed on the `virtual-labs` organization |

The project is licensed under AGPL (see `LICENSE`), and the repository is
public. Treat everything committed as public.

## 2. Architecture

```mermaid
flowchart LR
  B[Browser<br/>React app] -- "/api/*, /auth/*<br/>Bearer GitHub token" --> F[Vercel function<br/>api/index.js → backend/app.js]
  B -- static files --> S[Vercel static<br/>frontend/build]
  F -- SQL over TLS --> D[(PostgreSQL<br/>Supabase)]
  F -- "user's OAuth token:<br/>descriptors, workflows, tags" --> G[GitHub API]
  F -- "GitHub App token:<br/>Create Repo" --> G
  B -- OAuth sign-in --> GH[github.com]
```

- **One origin.** Vercel serves the React build and rewrites `/api/*`,
  `/auth/*` and `/healthz` to a single function (`api/index.js`), which loads
  the Express app in `backend/app.js`. Every other path returns `index.html`.
- **Two kinds of GitHub access:**
  - **The signed-in user's OAuth token** is used for lab operations:
    reading and committing descriptors, triggering workflows, creating tags
    and reverting. These actions are limited by the user's own GitHub
    permissions.
  - **The GitHub App** is used only by Create Repo. It has narrow
    permissions, and its private key never leaves the server.
- **The database** stores labs, hosting history, users and Create Repo
  requests. Only the backend connects to it.

## 3. Repository layout

```
api/index.js              Vercel function entry: exports backend/app.js
backend/
  app.js                  Express app: CORS, health check, OAuth endpoints, routers
  server.js               Local server (npm start)
  routes/                 lab.js, user.js, admin.js, repos.js, public.js
  controllers/            lab.js, user.js, admin.js, repos.js, lab-repos.js
  middleware/             authenticate.js, require-role.js, error-handler.js, not-found.js
  errors/                 HTTP error classes (BadRequest, Unauthenticated, Forbidden, ...)
  db/
    pool.js               pg pool, TLS setup, query helper
    migrate.js            migration runner (advisory lock, schema_migrations)
    labs.js, users.js, repo-requests.js   data access
    migrations/           001_ ... 010_ SQL files, applied in order
  github/
    app-auth.js           GitHub App auth: JWT → installation token (cached)
    repo-ops.js           every GitHub call Create Repo makes
    repo-names.js         experiment naming rules, topics, issue-link checks
    lab-repo.js           lab issue parser, lab names, lab-descriptor.json builder
  scripts/                migrate.js, import-from-sheets.js (one-time import)
  test/                   node:test suites and fixtures
frontend/
  src/Main.js             page switching and shared state
  src/components/         pages and widgets (see section 10)
  src/utils/              config, current user, lists, financial year, phases
  src/css/theme.css       app styles and palette variables
config/workflow.cfg       deployment workflow names → labels shown in the deploy queue
scripts/vercel-build.sh   build: migrations (production), then React build
ops/backup/               nightly encrypted database backup workflow (run from a private repo)
.github/workflows/        CI (tests) and a manual Vercel deploy fallback
docs/                     user-guide.md, technical-guide.md, deployment.md
vercel.json               install, build, rewrites, security headers
```

## 4. Authentication and roles

### The public view

Signing in is not needed to see **Summary** and **Labs and Experiments**.

- `/` renders `Main` with `publicView` (`App.js`, `Home`). A browser with a
  saved token goes on to `/dashboard`. `Protected` sends a browser without
  one back to `/`.
- In the public view, the menu shows only the Dashboard group, the top bar
  has a **Sign in with GitHub** button (to `/auth/github`) instead of the
  profile menu, and no user, descriptor or other signed-in call is made.
- The data comes from `GET /api/public/dashboard` (`routes/public.js`), the
  only API open without a token. It returns exactly what the dashboard shows:
  lab, repository, institute, domain, phase, experiment count, tag, dates
  (including the Reported date) and the number of hostings. It never
  includes who hosted, requested or reported anything. The answer is kept
  for 60 seconds per server instance (`Cache-Control: public, max-age=60`),
  so heavy traffic costs one query a minute.
- Experiment counts are plain numbers in the public view: the experiment
  list reads the lab's descriptor from GitHub and stays behind sign-in.
- A missing or expired token (any `401`) removes the token and returns the
  browser to the public view.
- Signed in but not in `app_users`: "No access yet", as before.

### Sign-in flow

1. The browser goes to `/auth/github`; Passport redirects to GitHub's OAuth
   consent page. The OAuth App requests the `user`, `repo` and `workflow`
   scopes, which the lab operations need.
2. GitHub redirects back to the frontend's `/callback` with a one-time
   `code`.
3. The frontend posts the code to `POST /auth/github/access_token`. The
   server exchanges it, using the OAuth client secret, for an access token
   and returns the token.
4. The frontend keeps the token in `localStorage` and sends it with each API
   call.

### Request authentication (`middleware/authenticate.js`)

Every `/api/*` route runs `authenticate` first:

1. It reads the token from `Authorization: Bearer <token>` (preferred) or,
   for older calls, from an `access_token` query or body field.
2. It asks GitHub who the token belongs to. The answer is cached for 5
   minutes, keyed by a SHA-256 hash of the token, so the token itself is
   never kept as a key.
3. The GitHub login must be in `app_users` and active. Otherwise the request
   gets `403`, and the frontend shows "No access yet".
4. `req.githubUser` and `req.appUser` (login and role) are set for the
   controllers.

### Roles (`middleware/require-role.js`)

| Role | Rank | Notes |
|---|---|---|
| viewer | 1 | read-only |
| reporter | 1 | viewer, plus edit the Reported date |
| deployer | 2 | edit descriptors, add labs, deploy, revert, tag |
| admin | 3 | everything, plus Onboard Lab, lab repositories (Host New Lab step 1), Reports and Users |

- `requireRole(min)` allows any role whose rank is at least `min`'s.
- `requireAnyRole(...roles)` allows only the roles listed. The Reported
  date uses `requireAnyRole("admin", "reporter")`, so Deployers are not
  allowed.
- The frontend hides what a role can't use (`utils/useCurrentUser.js`:
  `canDeploy`, `isAdmin`, `canEditReportedDate`), but **the server is the
  real check**.
- The app always keeps at least one active admin. An admin can't remove or
  turn off their own account. The first admin is seeded by migration `003`.

## 5. Database

PostgreSQL, accessed only by the backend through `db/pool.js`.

### Connection

- `DATABASE_URL`: the app's connection (on Supabase, the transaction pooler).
- `MIGRATION_DATABASE_URL`: used by migrations (on Supabase, the session
  pooler, which supports the advisory lock). It falls back to
  `DATABASE_URL`.
- TLS: when `DATABASE_CA_CERT` is set, the server certificate is verified
  against it. `DATABASE_SSL=disable` turns TLS off; use it only for a local
  database.
- `sslmode` and similar parameters are removed from the URL so the explicit
  TLS settings apply.
- Row level security is on for the app tables, and Supabase's public roles
  (`anon`, `authenticated`) have no access.

### Tables

| Table | Purpose | Main columns |
|---|---|---|
| `labs` | one row per lab repository | `repo_name` (unique), `repo_url`, `institute`, `lab_name`, `lab_url`, `discipline`, `descriptor_url`, `phase`, `experiment_count`, `live_tag`, `previous_tag`, `hosted_on`, `hosted_by`, hosting request fields, `last_attempt_*`, `first_hosted_on`, `reported_on`, `reported_by`, `reported_updated_at` |
| `hostings` | every hosting or revert (history) | `lab_id`, `repo_name`, `hosted_url`, `hosted_on`, `current_tag`, `previous_tag`, `requester`, `hosted_by`, `status`, `source` (`sheet` or `app`) |
| `app_users` | who may sign in | `github_login`, `name`, `role`, `active`, `added_by`, `updated_by`, `last_seen_at` |
| `repo_requests` | audit record of every Create Repo attempt | `kind` (`experiment` or `lab`), `repo_name`, `title`, `institute`, `template`, `requested_by`, `status`, `repo_url`, `error`, `issue_url`, `lab_name`, `topics`, `developers`, `pages_url`, `pages_enabled_at`, `base_url`, `descriptor` (jsonb) |
| `schema_migrations` | applied migration files | file name, applied time |

### Migrations

Files in `backend/db/migrations` run in name order, each one once, inside a
transaction, under an advisory lock (`db/migrate.js`).

| File | Change |
|---|---|
| `001_labs.sql` | `labs` |
| `002_hostings.sql` | `hostings` |
| `003_app_users.sql` | `app_users`; seeds the first admin |
| `004_first_hosted.sql` | `labs.first_hosted_on`, set on a new lab's first hosting |
| `005_first_hosted_years.sql` | first hosted dates for existing labs, by agreed financial year |
| `006_repo_requests.sql` | `repo_requests` |
| `007_repo_request_details.sql` | issue link, lab name, topics, developers |
| `008_repo_pages.sql` | Pages address and time |
| `009_reporter_role_reported_date.sql` | `reporter` role; `labs.reported_on` with who and when; starting values |
| `010_lab_repo_requests.sql` | `base_url`, `descriptor`; one live request per base address |

**Rules for new migrations:**

- Add a new numbered file and never edit an applied one.
- Make it safe to re-run where you can (`if not exists`).
- Enable row level security on any new table.

## 6. API reference

All `/api/*` routes except `/api/public/*` need a valid token of an active
user (section 4). Errors come back as JSON `{ "msg": "..." }` with a suitable
HTTP status.

### Public

| Method | Path | Purpose |
|---|---|---|
| GET | `/healthz` | `{status, database}`; `503` if the database is unreachable |
| GET | `/auth/github` | start GitHub OAuth |
| POST | `/auth/github/access_token` | exchange an OAuth `code` for a token |
| GET | `/api/public/dashboard` | every hosted lab for the public Summary and Labs and Experiments; read-only, no names, cached 60 s |

### `/api/user`

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/user` | any | the signed-in user's GitHub info and app role |

### `/api/lab`

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/` | any | lab search (Rehost Lab) |
| GET | `/dashboard` | any | all labs with the fields the dashboard needs |
| PATCH | `/dashboard/reported-date` | admin, reporter | set or clear a lab's Reported date |
| GET | `/get_descriptor` | any | a lab's `lab-descriptor.json` (optionally its URL) |
| POST | `/commit_descriptor` | deployer+ | commit an edited descriptor to the default branch |
| POST | `/add_lab` | deployer+ | add or update a lab in `labs` |
| GET | `/get_workflow_list` | any | a repository's workflows |
| POST | `/deploy` | deployer+ | dispatch a workflow; returns `workflowRunId` |
| POST | `/status` | deployer+ | status and conclusion of a workflow run |
| POST | `/create_tag` | deployer+ | create an annotated release tag on the default branch |
| GET | `/get_latest_tag` | any | latest and previous tags of a repository |
| POST | `/revert_tag` | deployer+ | force-move the default branch to a tag's commit |
| POST | `/add_analytics` | deployer+ | record a hosting (`hostings`) and update `labs` |
| GET | `/hosting_request?url=` | deployer+ | the GitHub handle to tag after a deployment: the author of the comment in the link (`…/issues/N#issuecomment-M`), or of the issue; only links in the organization; read with the user's token |
| GET | `/get_deployed_lab_list` | admin | Reports › Hosting History rows |
| GET | `/get_deployed_labs` | any | experiments with `deploy: true` in a lab's descriptor |

### `/api/admin` (admin)

| Method | Path | Purpose |
|---|---|---|
| GET | `/users` | list users |
| POST | `/users` | add a user (`login`, `role`) |
| PATCH | `/users/:login` | change `role` or `active` |
| DELETE | `/users/:login` | remove a user |

### `/api/repos` (admin)

| Method | Path | Purpose |
|---|---|---|
| GET | `/status` | whether the GitHub App settings are present (lists missing names, never values), and the template names |
| GET | `/options` | institutes (code, name, repository ending) for the form |
| GET | `/limits` | hourly limits left for the user and in total |
| GET | `/requests` | Reports › Onboarding History |
| GET | `/developers/:login` | check that a GitHub handle exists |
| POST | `/experiments/check` | check an experiment list (names, repeats, taken names) |
| POST | `/experiments` | create one experiment repository |
| POST | `/requests/:id/pages` | switch on GitHub Pages from `gh-pages` |
| GET | `/labs/options` | broad areas and defaults for the lab form |
| POST | `/labs/read-issue` | read and parse a lab hosting request issue |
| POST | `/labs/check` | check experiments, tags, name and base address |
| POST | `/labs` | create a lab repository and write its descriptor |

## 7. Deploying a lab: how it works

The deploy queue runs entirely from the browser (`components/NavBar.js` →
`deployLabs`, `getStatus`), calling the `/api/lab` endpoints with the user's
token.

```mermaid
sequenceDiagram
  participant UI as View Deploy Queue
  participant API as /api/lab
  participant GH as GitHub
  UI->>API: (revert only) POST /revert_tag {prevTag}
  API->>GH: update default branch ref to the tag's commit (force)
  UI->>API: POST /deploy {repoName, workflowName}
  API->>GH: workflow_dispatch on default branch
  API-->>UI: workflowRunId
  loop every 5 s until it finishes
    UI->>API: POST /status
    API->>GH: GET actions/runs/{id}
  end
  alt success, normal deploy
    UI->>API: POST /create_tag {next version}
    UI->>API: POST /add_analytics
  else success, revert
    UI->>API: POST /add_analytics
  end
```

- **Workflows** offered per lab come from `config/workflow.cfg` (the
  `[workflow]` section maps a workflow name to its label). The frontend reads
  it from the repository's `dev` branch on GitHub.
- **Next tag:** the latest tag's patch number plus one (`v1.0.3` → `v1.0.4`);
  `v1.0.0` for a lab with no tags.
- **After success**, the queue shows a message for the hosting request
  (`DeployMessages.js`). `hostedBefore` comes from the lab search result
  (`toSearchResult` in `db/labs.js`: the lab has a hosting date, live tag or
  first hosted date), so a lab never hosted gets "hosted successfully" with its
  URL, and others "rehosted"; a revert gets "reverted to the previous version".
  The app never posts it.
- **Recording a hosting** (`add_analytics`):
  - adds a `hostings` row
  - updates the lab's live and previous tags and hosting fields
  - sets `first_hosted_on` the first time a lab is ever hosted
- **Descriptor validation** in Rehost Lab uses `ajv` with the official lab
  descriptor schema from the `ph3-lab-mgmt` repository.
- While any lab is in progress, the menu locks other pages (`isDeploying`).

## 8. Onboard Lab (Create Repo): how it works

Onboard Lab (experiment repositories) and Host New Lab's first step (a lab
repository) create repositories;
every request is listed in Reports › Onboarding History, where GitHub Pages is also switched on for
new experiment repositories. On the server, these are still the
`/api/repos` routes ("Create Repo" in the code).

Admins only. All GitHub calls go through `github/repo-ops.js` and use the
**GitHub App**, never the user's token.

### GitHub App authentication (`github/app-auth.js`)

- The server signs a short-lived JWT with the App's private key, using
  Node's `crypto`, and exchanges it for an installation token (valid for one
  hour).
- The installation token is cached. If GitHub answers 403 "Resource not
  accessible by integration", the cache is reset and the call is tried once
  more. A token keeps the permissions the App had when the token was issued.
- **Repository permissions needed:**
  - Administration: write
  - Contents: write
  - Pages: write
  - Issues: read
  - Metadata: read

  No organization permissions. Any permission change must be accepted by an
  organization owner.

### Experiment repositories (`controllers/repos.js`, `github/repo-names.js`)

1. `POST /experiments/check` validates the whole list:
   - experiment names, with numbering stripped
   - short names
   - repeats within the list
   - names already taken on GitHub
   - topics and handles

   The page lets the user edit short names.
2. `POST /experiments` is called once per experiment. It:
   - re-checks everything
   - enforces the hourly limits (30 per user, 60 in total, rolling, counted
     from `repo_requests`)
   - generates the repository from the experiment template (public)
   - creates `testing` from `main`, then `dev` from `testing`
   - sets the description, topics and homepage
     (`https://virtual-labs.github.io/<repo>/`)
   - invites each handle with **push** (write) permission
   - switches on Pages if `gh-pages` already exists
3. Every attempt is written to `repo_requests`, failures included, with the
   error text.
4. `POST /requests/:id/pages` switches on Pages later, once the template's
   workflow has created `gh-pages`. It works only for experiment repositories
   created by the app.

**Naming rules** (`repo-names.js`):

- The pattern is `exp-<short-name>-<institute>`, with at most five words in
  total.
- The institute code is lowercased; DLBG becomes `dei`, in repository names
  only.
- Small words and generic opening words are dropped from the short name, and
  single letters joined by a hyphen are kept (`3-D` → `3d`).

### Lab repositories (`controllers/lab-repos.js`, `github/lab-repo.js`)

1. `POST /labs/read-issue` reads an issue (only in the `virtual-labs`
   organization). `parseLabIssue` splits it into numbered form items and
   builds:
   - lab name and phase (`2`, `3` or `"3-ext"`)
   - broad area: one of 11 fixed areas, suggested from the discipline
   - introduction
   - objective: bullet points become an HTML list
   - course alignment: the paragraph, then one entry per table row
   - target audience: lines starting with "UG" go under UG, the rest under PG
   - experiments: name, short name, repository, tag (`Main/v1.0.0` →
     `v1.0.0`), `deploy: true`
2. `buildLab` suggests the repository name (`lab-<short>-<inst>`) and base
   address (`<initials>-<inst>.vlabs.ac.in`). It builds `lab-descriptor.json`
   with a fixed key order that matches hand-made descriptors.
3. `POST /labs/check` requires that:
   - each experiment repository exists and has its tag
   - the repository name is free
   - the base address is not used by a hosted lab (`labs.lab_url`) or by a
     live lab request
4. `POST /labs` re-checks, generates the repository from the lab template
   (`main` only), waits for the branch, and replaces `lab-descriptor.json` in
   one commit. It stores the descriptor in `repo_requests`.

**What the app never does:**

- delete or rename repositories
- change a repository it didn't create
- post issue comments (it only drafts them)
- switch Pages off
- set custom domains

## 9. Dashboard: how the figures are worked out

`GET /api/lab/dashboard` (signed in) or `GET /api/public/dashboard` (public
view) returns all labs; both give the same fields. Every figure is computed in
the browser (`components/dashboard/DashboardPage.js`), so filters apply to all
of it.

- **Filters** (`DashboardFilters.js`): search text, plus Institute, Domain
  and Phase as lists of ticked values (any number each). They are held in
  `Main.js` (`dashFilters`) and shared by the Summary and Labs and
  Experiments pages. A lab matches when it is in one of the ticked values of
  every filter that has some. Each option's count is worked out with that
  filter left out (`filterLabs(labs, filters, skip)`), so it shows what
  ticking the box would give.
- **Where the filters show:** the left menu gives an empty slot
  (`filterSlotRef` in `NavBar.js`, `filterSlot` in `Main.js`), and
  `DashboardPage` draws the filters into it with a React portal. When the
  slot doesn't exist (menu collapsed, Dashboard closed) or on narrow screens,
  the filters show at the top of the page.
- **Summary:** the totals (`Totals`), then tabs Financial year wise, Phase
  wise (`PhaseCards`), Institute wise and Domain wise. The open tab is kept
  in `Main.js` (`summaryTab`).
- **Totals** and **phase cards** come from the filtered labs. Phases are not hard-coded: `utils/phases.js` turns `3-ext`
  into "Phase 3 Extended", and a new value adds its own card and column.
- **Financial year** (April to March, `utils/financialYear.js`) is taken
  from `labs.first_hosted_on`. Labs without a date go into a "not recorded
  yet" row.
- **Labs and Experiments table:** `DashboardLabs.js`, with the Reported date
  editor and the CSV export.

## 10. Frontend structure

There is no router for the main pages. `Main.js` holds one `page` value
(`summary`, `labs`, `onboard-exp`, `onboard-lab`, `host-new`, `host-update`,
`queue`, `report-repos`, `report-hosting`, `users`); `NavBar.js` sets it from
the left menu. `PAGE_ROLES` in `Main.js` says which role each page needs: a
page the role can't open shows the Summary instead (the server refuses its
data anyway).

The menu, in order:

| Menu item | Pages | Role |
|---|---|---|
| Dashboard (group) | Summary, Labs and Experiments | everyone, signed in or not |
| Onboard Lab | Experiment repositories (one page) | admin |
| Host New Lab | two steps: Lab repository, then Host the lab | deployer (step 1 needs admin) |
| Rehost Lab | (one page) | deployer |
| View Deploy Queue | (one page) | deployer |
| Reports (group) | Onboarding History, Hosting History | admin |
| Admin | Users | admin |
| Help | the User Guide; visitors not signed in get the visitor guide | everyone |

Groups stay open until the user closes them (`openGroups` in `NavBar.js`):
selecting a closed group opens it and its first page; selecting an open group
closes it. The group of the page shown always opens. Filters show in
the menu, under their group, on the pages listed in `FILTER_PAGES`
(`NavBar.js`): the Dashboard pages and both Reports pages; they stay there even
with the group closed. Menu items don't shrink when the filters make the menu
taller (`flex-shrink: 0`); the menu scrolls.
Host New Lab and Rehost Lab have a View Deploy Queue button in the top bar;
the queue page has the Deploy button.

| File | What it is |
|---|---|
| `Main.js` | page switching (`page`, `PAGE_ROLES`), dashboard filters, experiments view, Rehost Lab and View Deploy Queue layouts |
| `App.js`, `Protected.js` | routes: `/` public view (or on to `/dashboard` when signed in), `/dashboard` the full app, `/callback` sign-in, `/signin` the older sign-in page |
| `components/NavBar.js` | header, Sign in button (public view) or profile menu, left menu (role-aware groups, and the filter slot under the Dashboard), the View Deploy Queue and Deploy buttons, and the deploy sequence |
| `components/SignIn.js` | sign-in page and the short sign-in messages |
| `components/dashboard/DashboardPage.js` | Summary (`page="summary"`) and Labs and Experiments (`page="labs"`) |
| `components/dashboard/DashboardFilters.js`, `DashboardLabs.js` | checkbox filters with counts; labs table, Reported date and CSV |
| `components/ExperimentTable.js` | a lab's experiments, with a back button |
| `components/hosting/HostNewLabPage.js` | Host New Lab: the two steps (step 1 is `CreateRepoPage mode="lab"` with a Next button) |
| `components/hosting/NewHostPage.js` | Host New Lab, step 2: read the descriptor, add the lab, add it to the deploy queue |
| `components/search-box-component/*`, `SearchBox.js`, `ResultViewBox.js` | Rehost Lab: search and the descriptor editor |
| `utils/prepareDeploy.js` | `prepareDeployItem`: tags, experiment count, phase and workflows for a lab going into the queue (used by Host New Lab and Rehost Lab) |
| `components/HostingInfoForm.js` | hosting request details when adding to the deploy queue, including the requester's GitHub handle, read from the link (`/hosting_request`) |
| `components/hosting/DeployMessages.js` | View Deploy Queue: for each lab whose deployment is done, the message for its hosting request (`deployMessage`: hosted with URL / rehosted / reverted, by `hostedBefore` and `revert`), with Copy and open the issue |
| `utils/copyText.js` | `copyText` and `copyAndOpen` (copy inside the click, then open the link), used by the deploy messages and the Onboard Lab draft comment |
| `components/DeployTable.js` | deploy queue table |
| `components/AnalyticsTable.js` | Reports › Hosting History, with its filters (`HostingFilters`) |
| `components/filters/SideFilters.js` | shared parts of the filters in the left menu: `FilterPanel` (opens and closes, starts closed), `Section`, `Facet` (ticked boxes with counts), `TextSearch`, `DateRange`, `NumberRange`, `facetOptions` (counts with the other filters applied), and `InMenu` (draws the panel into the menu slot, or at the top of the page without one). Used by the Dashboard, Hosting History and Onboarding History |
| `components/repos/CreateRepoPage.js` | `mode="experiment"`: Onboard Lab, with a "Waiting for GitHub Pages" table under the form (experiment repositories created but without Pages; a row leaves it once Pages is set up); `mode="lab"`: Host New Lab step 1; `mode="history"`: Reports › Onboarding History |
| `components/repos/LabRepoForm.js` | the lab repository form |
| `components/AddLab.js` | the old Add lab pop-up; no longer used (replaced by `NewHostPage.js`) |
| `components/UsersPage.js` | Users |
| `components/HelpPage.js` | Help: shows `docs/user-guide.md` to signed-in users and `docs/visitor-guide.md` (only Summary, Labs and Experiments and the filters) in the public view. `scripts/copy-help.js` copies both to `public/help/` before `npm start` and `npm run build` (the copies are git-ignored); the page renders it with `marked`, with GitHub-style heading ids so the contents links work, and links to other docs open on GitHub |
| `utils/config_data.js` | API base paths (`SEARCH_API`, `ADMIN_API`, `REPOS_API`), schema and workflow config loaders, table styles |
| `utils/useCurrentUser.js` | signed-in user and role helpers |
| `utils/useLabList.js`, `useSearchList.js` | deploy queue and search state |

**Styles:** `css/theme.css` (the palette variables are at the top), plus
Tailwind classes. Every table is centred. Keep new UI in the same style:
`page-h` and `page-sub` for page titles, `vl-section` for panels, and
`dash-tile` for stat tiles.

## 11. Configuration

Only the **names** are listed here. Values are set in the Vercel project's
Production environment (sensitive ones marked **Sensitive**) and, for local
work, in `backend/.env`, which is git-ignored. `backend/.env.example` lists
the names with empty values.

### Backend

| Name | Purpose |
|---|---|
| `GITHUB_OWNER` | GitHub organization (`virtual-labs`) |
| `GITHUB_CLIENT_ID` | OAuth App client ID |
| `GITHUB_CLIENT_SECRET` | OAuth App client secret (**secret**) |
| `DATABASE_URL` | app database connection (**secret**) |
| `MIGRATION_DATABASE_URL` | migration connection (**secret**) |
| `DATABASE_CA_CERT` | database CA certificate, one line with `\n` |
| `DATABASE_SSL` | `disable` for a local database only |
| `DATABASE_POOL_MAX` | pool size (optional) |
| `GITHUB_APP_ID` | GitHub App ID |
| `GITHUB_APP_PRIVATE_KEY` | GitHub App private key, full PEM text (**secret**) |
| `GITHUB_APP_INSTALLATION_ID` | optional; found from `GITHUB_OWNER` if not set |
| `EXPERIMENT_TEMPLATE_REPO` | optional; defaults to `ph3-exp-template` |
| `LAB_TEMPLATE_REPO` | optional; defaults to `ph3-lab-template` |
| `ALLOWED_ORIGINS` | comma-separated origins allowed by CORS |
| `APP_TIMEZONE` | time zone for dates (for example `Asia/Kolkata`) |
| `PORT` | local server port (default `5005`) |
| `TEST_DATABASE_URL` | empty database used by the database tests |

### Frontend (build time)

| Name | Purpose |
|---|---|
| `REACT_APP_API_BASE_URL` | API base; `/` on Vercel (same origin) |
| `REACT_APP_FRONTEND_ENV` | environment label |

The `SPREADSHEET_*` settings are used only by the one-time Google Sheets
import script.

## 12. Local development

Requirements: Node.js 24, and a local PostgreSQL. Never use the live
database for development.

```bash
# backend
cd backend
cp .env.example .env        # fill in your local values; never commit .env
npm ci
npm run migrate
npm start                   # API on http://localhost:5005

# frontend (second terminal)
cd frontend
npm ci
npm start                   # site on http://localhost:3000
```

- For a local database, set `DATABASE_SSL=disable`.
- **Sign-in locally:** the production OAuth App redirects to the production
  site. Create your own OAuth App with the callback
  `http://localhost:3000/callback` and use its ID and secret in your `.env`.
  Add your GitHub login to `app_users` in your local database.
- **Create Repo locally** needs a GitHub App. Use a test organization and
  your own App, not the production one.

## 13. Tests

```bash
cd backend
npm test        # node --test --test-concurrency=1
```

- The database tests run only when `TEST_DATABASE_URL` points at an
  **empty** PostgreSQL database (they reset tables); otherwise they are
  skipped. Tests run one file at a time for that reason.
- Suites:
  - `authenticate` and `require-role`
  - `labs-db` and `reported-date`
  - `repo-create`
  - `lab-repo`: the issue parser and descriptor; a fixture issue must produce
    a known descriptor exactly
  - `sheet-import` and `xlsx-rows`
- CI (`.github/workflows/ci.yml`) starts a PostgreSQL service and runs the
  tests on pushes and pull requests to `main` and `upgrade`.
- Frontend check: `cd frontend && CI=false npx react-scripts build` must
  compile without errors.

## 14. Build and deployment

- **Vercel project settings** live in `vercel.json`:
  - installs both apps
  - builds with `scripts/vercel-build.sh`
  - serves `frontend/build`
  - gives the function 60 s
  - adds security headers (`X-Content-Type-Options`, `X-Frame-Options:
    DENY`, `Referrer-Policy`)
- **Production builds only.** `ignoreCommand` skips preview builds, because
  there is a single database.
- **Migrations run on deploy.** `vercel-build.sh` applies pending migrations
  on production builds before building React. A failed migration stops the
  deploy.
- **Ways to deploy:**
  - push to the production branch (Vercel's Git integration)
  - `npx vercel --prod` from a clean working copy (this uploads local files,
    committed or not)
  - the manual "Deploy to Vercel" GitHub Actions workflow, as a fallback
- `.vercelignore` keeps `backend/.env`, `backend/secrets/` and local
  reports out of uploads.

Full first-time setup (Vercel, Supabase, the OAuth App and the GitHub App) is
in [deployment.md](./deployment.md).

## 15. Backups

`ops/backup/nightly-backup.yml` dumps the database every night, encrypts it
with a passphrase, and keeps it for 30 days as a workflow artifact. It must
run from a **private** repository, with its secrets stored there. Restore
steps are in `ops/backup/README.md`. Test restores against a throwaway
database, never the live one.

## 16. Security practices

- **Secrets** exist only in the hosting provider's settings and in local,
  git-ignored files: `backend/.env`, `backend/secrets/` and `*.pem` are in
  `.gitignore`.
  - Never commit them, log them, put them in URLs you share, or paste them
    into issues, chat or docs.
  - Refer to settings by name only.
- **The GitHub App private key** is stored only in the hosting provider's
  settings. Delete local `.pem` files after setup. If a key may have leaked,
  delete it in the App's settings (every token from it stops working), then
  generate and set a new one. The organization audit log shows what the App
  did.
- **Data exports** (spreadsheets, database dumps, import reports) never go
  into this public repository.
- **Least privilege:**
  - Roles are checked on the server for every request.
  - The GitHub App has only the repository permissions listed in section 8.
  - Invited developers get write access, never admin.
- **Database:** TLS with certificate verification, row level security, and
  no access for public database roles.
- **CORS** allows only `ALLOWED_ORIGINS`. Tokens are cached only as hashes.
- **Review before merging** anything that adds a GitHub call, a new
  permission or a new setting.

## 17. Common changes: how to

**Change the help:** edit `docs/user-guide.md` (signed in) or
`docs/visitor-guide.md` (public view; keep it to what visitors can see and
do); the Help page shows them after the next build.

**Add a page:**

1. Create the component under `frontend/src/components/`.
2. Add its key and role to `PAGE_ROLES` in `Main.js`, and render the
   component when `shown` is that key.
3. Add it to `pages` in `NavBar.js`, on its own or as a child of a group,
   gated by role. The public view shows only the Dashboard group; don't add a
   page to it unless it needs no sign-in.
4. Use the existing layout classes.

**Add an API endpoint:**

1. Add a controller function in `backend/controllers/`.
2. Register it in the matching `routes/` file with `requireRole` or
   `requireAnyRole`. Add to `routes/public.js` only data meant for anyone
   with the link: read-only, and with no names or personal details.
3. Put SQL in `db/`.
4. Add a test in `backend/test/`.

**Change the database:**

1. Add `backend/db/migrations/0NN_description.sql`.
2. Run `npm run migrate` locally, then run the tests.
3. Production applies it on the next deploy.

**Add a deployment workflow option:** add `workflow-name = label` under
`[workflow]` in `config/workflow.cfg`. The frontend reads this file from the
`dev` branch.

**Add a role:**

1. Update the `app_users.role` check with a migration.
2. Add the role's rank in `require-role.js`.
3. Add the frontend helpers in `useCurrentUser.js`.
4. Update the Users page role list.
5. Update the role tables in both guides.

## 18. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| "No access yet" after sign-in | the login isn't in `app_users` or is inactive; add or turn it on in Users |
| The public view shows old numbers | the public data is kept for 60 seconds; reload after a minute |
| `/healthz` returns 503 | the database is unreachable: check the connection settings, that the database project isn't paused, and the network (some networks block ports 5432 and 6543) |
| A deploy fails during the build | a migration failed; the build log shows which file. Fix it with a new migration |
| Onboard Lab shows "not set up yet" | the GitHub App ID or private key isn't set, or the App isn't installed |
| 403 "Resource not accessible by integration" | the GitHub App lacks a permission, or a permission change hasn't been accepted by an organization owner |
| A new experiment repository never gets `gh-pages` | the first push came before GitHub registered its workflows; push a small change to `testing`, then use Set up Pages |
| `npx vercel --prod` ends with `ECONNRESET` | the network dropped while the CLI waited; check the deployment in the Vercel dashboard (it may have succeeded) and retry on a stable network |
| A descriptor shows as invalid | compare it with the schema errors listed under the editor |
