-- The Reporter role, and each lab's Reported date.
--
-- Reporter: sees what a Viewer sees, and can edit the Reported date on the
-- Dashboard's All labs tab. Admins can edit it too; Deployers cannot.
alter table app_users drop constraint if exists app_users_role_check;
alter table app_users
  add constraint app_users_role_check
  check (role in ('admin', 'deployer', 'reporter', 'viewer'));

-- One Reported date per lab, with who last changed it and when.
alter table labs add column if not exists reported_on date;
alter table labs add column if not exists reported_by text;
alter table labs add column if not exists reported_updated_at timestamptz;

-- Starting values, to be corrected by Reporters: a fixed made-up date inside
-- the financial year of the lab's First Hosted Date (April to March), not
-- before that date and not after today. The day is worked out from the
-- repository name, so running this again gives the same dates. Only empty
-- values are filled.
with span as (
  select id,
         repo_name,
         greatest(
           first_hosted_on,
           make_date(
             case when extract(month from first_hosted_on) >= 4
                  then extract(year from first_hosted_on)::int
                  else extract(year from first_hosted_on)::int - 1 end,
             4, 1)
         ) as from_day,
         least(
           current_date,
           make_date(
             case when extract(month from first_hosted_on) >= 4
                  then extract(year from first_hosted_on)::int + 1
                  else extract(year from first_hosted_on)::int end,
             3, 31)
         ) as to_day
    from labs
   where reported_on is null
     and first_hosted_on is not null
)
update labs l
   set reported_on = s.from_day
                     + (abs(hashtext(s.repo_name)::bigint) % greatest(s.to_day - s.from_day + 1, 1))::int,
       reported_by = 'starting value',
       reported_updated_at = now()
  from span s
 where l.id = s.id
   and s.to_day >= s.from_day;
