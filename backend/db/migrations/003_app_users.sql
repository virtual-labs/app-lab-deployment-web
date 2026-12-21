-- Who may use the app, and what they may do.
--   viewer:   search labs, read descriptors, see Hosting Info
--   deployer: viewer, plus add labs, edit descriptors, deploy and revert
--   admin:    deployer, plus manage users on the Users page
-- Replaces the ALLOWED_GITHUB_USERS setting. GitHub logins are matched
-- without regard to letter case.
create table if not exists app_users (
  id bigint generated always as identity primary key,
  github_login text not null,
  name text,
  avatar_url text,
  role text not null check (role in ('admin', 'deployer', 'viewer')),
  active boolean not null default true,
  added_by text,
  updated_by text,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists app_users_login_idx
  on app_users (lower(github_login));

-- The first admin, so someone can sign in and add everyone else.
insert into app_users (github_login, role, added_by)
values ('ravikiran2020', 'admin', 'setup')
on conflict do nothing;

alter table app_users enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.app_users from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.app_users from authenticated';
  end if;
end
$$;
