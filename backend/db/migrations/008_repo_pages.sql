-- GitHub Pages for repositories created from the app: the site address,
-- once Pages has been switched on from the gh-pages branch.
alter table repo_requests add column if not exists pages_url text;
alter table repo_requests add column if not exists pages_enabled_at timestamptz;
