-- One row per lab repository, holding its current state only.
-- Deployment history lives in GitHub (tags and Actions runs).
create table if not exists labs (
  id bigint generated always as identity primary key,

  -- identity
  repo_name text not null unique,
  repo_url text not null,
  institute text not null,
  lab_name text not null,
  lab_url text,
  discipline text,
  descriptor_url text,
  phase text,
  sheet_row_number integer,

  -- live version: changes only when a deploy succeeds
  live_tag text,
  previous_tag text,
  hosted_on date,
  hosted_by text,
  hosting_request_url text,
  hosting_requester text,
  hosting_request_date date,
  remarks text,
  experiment_count integer,
  hosting_status text,

  -- last attempt: changes on every run, failed or not (filled in a later stage)
  last_attempt_result text,
  last_attempt_workflow text,
  last_attempt_run_url text,
  last_attempt_error text,
  last_attempt_by text,
  last_attempt_on timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists labs_hosted_on_idx on labs (hosted_on);

-- Supabase exposes tables in the public schema through its Data API.
-- Row level security with no policies, plus revoked grants, keeps that API
-- out; the app connects as the table owner, which is not affected.
alter table labs enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.labs from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.labs from authenticated';
  end if;
end
$$;
