const { query } = require("./pool");

// A request still "creating" after this long was cut off (for example the
// server timed out); it is closed as failed so the name can be tried again.
const STALE_MINUTES = 10;

const toRequest = (row) => ({
  id: Number(row.id),
  kind: row.kind,
  repoName: row.repo_name,
  title: row.title,
  institute: row.institute,
  labId: row.lab_id === null ? null : Number(row.lab_id),
  labName: row.lab_name || row.linked_lab_name || null,
  issueUrl: row.issue_url || null,
  topics: row.topics || [],
  developers: row.developers && row.developers.length ? row.developers : row.developer_login ? [row.developer_login] : [],
  template: row.template,
  developer: row.developer_login,
  requestedBy: row.requested_by,
  status: row.status,
  repoUrl: row.repo_url,
  error: row.error,
  pagesUrl: row.pages_url || null,
  baseUrl: row.base_url || null,
  pagesEnabledAt: row.pages_enabled_at || null,
  createdAt: row.created_at,
  finishedAt: row.finished_at,
});

const closeStaleRequests = (db = { query }) =>
  db.query(
    `update repo_requests
        set status = 'failed', error = 'Stopped before finishing', finished_at = now()
      where status = 'creating' and created_at < now() - make_interval(mins => $1)`,
    [STALE_MINUTES]
  );

// How many requests this person (and everyone) made in the last hour.
const countRecentRequests = async (login, db = { query }) => {
  const { rows } = await db.query(
    `select count(*) filter (where lower(requested_by) = lower($1))::int as mine,
            count(*)::int as everyone
       from repo_requests
      where created_at > now() - interval '1 hour'`,
    [login]
  );
  return rows[0];
};

// When this person's and everyone's requests in the last hour were made,
// oldest first, and the database's clock (so the times agree).
const recentRequestTimes = async (login, db = { query }) => {
  const { rows } = await db.query(
    `select created_at, lower(requested_by) = lower($1) as mine
       from repo_requests
      where created_at > now() - interval '1 hour'
      order by created_at`,
    [login]
  );
  const { rows: clock } = await db.query("select now() as now");
  return {
    now: clock[0].now,
    mine: rows.filter((r) => r.mine).map((r) => r.created_at),
    everyone: rows.map((r) => r.created_at),
  };
};

// Starts a request. Returns null if the name already has a live request.
const startRequest = async (request, db = { query }) => {
  const { rows } = await db.query(
    `insert into repo_requests
       (kind, repo_name, title, institute, lab_id, template, developer_login, requested_by,
      issue_url, lab_name, topics, developers, base_url, descriptor)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     on conflict do nothing
     returning *`,
    [
      request.kind,
      request.repoName,
      request.title,
      request.institute,
      request.labId || null,
      request.template,
      (request.developers && request.developers[0]) || null,
      request.requestedBy,
      request.issueUrl || null,
      request.labName || null,
      request.topics || [],
      request.developers || [],
      request.baseUrl || null,
      request.descriptor ? JSON.stringify(request.descriptor) : null,
    ]
  );
  return rows[0] ? toRequest(rows[0]) : null;
};

const finishRequest = async (id, { status, repoUrl = null, error = null }, db = { query }) => {
  const { rows } = await db.query(
    `update repo_requests
        set status = $2, repo_url = coalesce($3, repo_url), error = $4, finished_at = now()
      where id = $1
      returning *`,
    [id, status, repoUrl, error]
  );
  return rows[0] ? toRequest(rows[0]) : null;
};

const findRequest = async (id, db = { query }) => {
  const { rows } = await db.query("select * from repo_requests where id = $1", [id]);
  return rows[0] ? toRequest(rows[0]) : null;
};

const savePages = async (id, url, db = { query }) => {
  const { rows } = await db.query(
    `update repo_requests set pages_url = $2, pages_enabled_at = coalesce(pages_enabled_at, now())
      where id = $1 returning *`,
    [id, url]
  );
  return rows[0] ? toRequest(rows[0]) : null;
};

// Is this lab base address already used, by a hosted lab or by a lab
// repository created from the app?
const baseUrlInUse = async (baseUrl, db = { query }) => {
  const { rows } = await db.query(
    `select repo_name from labs
      where lower(regexp_replace(coalesce(lab_url, ''), '^https?://|/+$', '', 'g')) = lower($1)
     union all
     select repo_name from repo_requests
      where lower(base_url) = lower($1) and status in ('creating', 'created', 'partial')
     limit 1`,
    [baseUrl]
  );
  return rows[0] ? rows[0].repo_name : null;
};

const listRequests = async ({ limit = 100 } = {}, db = { query }) => {
  const { rows } = await db.query(
    `select r.*, l.lab_name as linked_lab_name
       from repo_requests r
       left join labs l on l.id = r.lab_id
      order by r.created_at desc, r.id desc
      limit $1`,
    [limit]
  );
  return rows.map(toRequest);
};

module.exports = {
  closeStaleRequests,
  countRecentRequests,
  recentRequestTimes,
  startRequest,
  finishRequest,
  listRequests,
  findRequest,
  baseUrlInUse,
  savePages,
  toRequest,
};
