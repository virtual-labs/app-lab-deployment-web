-- Every request to create a repository from the app, kept as an audit
-- record: who asked, for what, and how it ended. Rows are never deleted.
--   status: creating  the app is working on it
--           created   repository, branches and invite all done
--           partial   repository created, but a later step failed (see error)
--           failed    nothing was created (see error)
create table if not exists repo_requests (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('experiment', 'lab')),
  repo_name text not null,
  title text not null,
  institute text not null,
  lab_id bigint references labs (id) on delete set null,
  template text not null,
  developer_login text,
  requested_by text not null,
  status text not null default 'creating'
    check (status in ('creating', 'created', 'partial', 'failed')),
  repo_url text,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists repo_requests_created_idx on repo_requests (created_at desc);
create index if not exists repo_requests_by_idx on repo_requests (lower(requested_by), created_at desc);

-- One live request per name: a double click or two admins at once cannot
-- both create the same repository.
create unique index if not exists repo_requests_live_name_idx
  on repo_requests (lower(repo_name))
  where status in ('creating', 'created', 'partial');

alter table repo_requests enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.repo_requests from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.repo_requests from authenticated';
  end if;
end
$$;
