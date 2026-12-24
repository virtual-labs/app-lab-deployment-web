-- Details now taken for each repository request: the forum issue it came
-- from, the lab name used in the description, the topics set on GitHub, and
-- every developer invited (primary and secondary, write access only).
alter table repo_requests add column if not exists issue_url text;
alter table repo_requests add column if not exists lab_name text;
alter table repo_requests add column if not exists topics text[] not null default '{}';
alter table repo_requests add column if not exists developers text[] not null default '{}';

-- Requests made before this change kept one developer in developer_login.
update repo_requests
   set developers = array[developer_login]
 where developer_login is not null and developers = '{}';

create index if not exists repo_requests_issue_idx on repo_requests (issue_url);
