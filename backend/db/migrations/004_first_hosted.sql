-- When a lab was first hosted: the date that puts it in a financial year
-- (April to March) on the Dashboard's Financial Year wise summary.
--   New labs: set automatically on their first hosting through the app.
--   Labs from before: left empty here, filled in from the team's records.
-- Re-hosting or reverting never changes it.
alter table labs add column if not exists first_hosted_on date;

create index if not exists labs_first_hosted_on_idx on labs (first_hosted_on);
