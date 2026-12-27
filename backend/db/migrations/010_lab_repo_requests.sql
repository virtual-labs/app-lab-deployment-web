-- Lab repositories created from the app: the lab's base address and the
-- lab-descriptor.json written into it, kept with the request.
alter table repo_requests add column if not exists base_url text;
alter table repo_requests add column if not exists descriptor jsonb;

-- One live request per base address, so two labs cannot be given the same.
create unique index if not exists repo_requests_live_base_idx
  on repo_requests (lower(base_url))
  where base_url is not null and status in ('creating', 'created', 'partial');
