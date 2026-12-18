# Deployment: Vercel + Supabase

The app runs as one Vercel project on the Hobby plan: the React build is served
as static files and the Express backend runs as a single function
(`api/index.js` → `backend/app.js`). Data lives in Supabase PostgreSQL.
Deploys run from GitHub Actions (`.github/workflows/deploy-vercel.yml`):
`upgrade` → staging preview, `main` → production.

| Piece | Where |
| --- | --- |
| Frontend | `frontend/` (Create React App), built by Vercel |
| API | `backend/app.js`, served under `/api`, `/auth`, `/healthz` |
| Database schema | `backend/db/migrations/*.sql`, applied by `npm run migrate` on every deploy |
| One-time import | `backend/scripts/import-from-sheets.js` |
| Backups | `ops/backup/` (runs from a private repository) |

## Local development

```bash
cd backend && cp .env.example .env   # fill in DATABASE_URL etc.
npm ci && npm run migrate && npm start      # API on http://localhost:5005
cd ../frontend && npm ci && npm start        # site on http://localhost:3000
```

The local GitHub OAuth App's callback URL is `http://localhost:3000/callback`.

## Tests

`cd backend && npm test`. Database tests run when `TEST_DATABASE_URL` points
at an empty PostgreSQL database (CI starts one); otherwise they are skipped.

## Importing the Google Sheet

Needs the existing `backend/secrets/spreadsheet.js` and
`backend/secrets/service-account-secret.json`, plus `MIGRATION_DATABASE_URL`.

```bash
cd backend
npm run migrate
npm run import:sheets -- --dry-run                 # report only
GITHUB_TOKEN=... npm run import:sheets -- --dry-run --check-github
npm run import:sheets                              # write
```

Read `backend/import-report.json`: fix listed problems in the sheet and run
again. The import updates rather than duplicates, so it can run any number of
times; run it one last time just before switching over.

## Vercel Hobby plan notes

- Hobby is for personal, non-commercial use; this risk was accepted.
- Only the Vercel account owner's token is used to deploy (`VERCEL_TOKEN`).
- Hobby cron jobs run once a day, so scheduled work uses GitHub Actions.
