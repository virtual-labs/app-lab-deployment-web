-- Every hosting, oldest first: the 877 rows imported from the sheet's
-- "AWS Hosted Labs" tab (source 'sheet') and each hosting or revert the app
-- records from now on (source 'app'). labs keeps each lab's current state.
create table if not exists hostings (
  id bigint generated always as identity primary key,
  lab_id bigint references labs (id) on delete set null,
  repo_name text,
  institute text,
  lab_name text,
  phase text,
  hosted_url text,
  remarks text,
  experiment_count integer,
  hosting_request_date date,
  hosted_on date,
  current_tag text,
  previous_tag text,
  hosting_request_url text,
  requester text,
  hosted_by text,
  status text,
  source text not null default 'app' check (source in ('sheet', 'app')),
  sheet_row integer,
  created_at timestamptz not null default now()
);

create index if not exists hostings_lab_idx on hostings (lab_id, hosted_on);
create index if not exists hostings_hosted_on_idx on hostings (hosted_on);

alter table hostings enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.hostings from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.hostings from authenticated';
  end if;
end
$$;
