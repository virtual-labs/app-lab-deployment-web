#!/bin/sh
# Vercel build: production builds apply database migrations first, then the
# React app is built. Works the same for `vercel --prod` uploads and, later,
# for builds started by a connected GitHub repo.
set -e

if [ "$VERCEL_ENV" = "production" ]; then
  echo "Applying database migrations..."
  # Uses MIGRATION_DATABASE_URL (Supabase session pooler), or DATABASE_URL if
  # that is not set. Fails the build if neither is set or the database is
  # unreachable, so the site never goes live on an out-of-date database.
  npm run migrate --prefix backend
fi

cd frontend
CI=false REACT_APP_API_BASE_URL=/ npm run build
