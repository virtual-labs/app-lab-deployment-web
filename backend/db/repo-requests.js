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
  labName: row.lab_name || null,
  template: row.template,
  developer: row.developer_login,
  requestedBy: row.requested_by,
  status: row.status,
  repoUrl: row.repo_url,
  error: row.error,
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

// Starts a request. Returns null if the name already has a live request.
const startRequest = async (request, db = { query }) => {
  const { rows } = await db.query(
    `insert into repo_requests
       (kind, repo_name, title, institute, lab_id, template, developer_login, requested_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict do nothing
     returning *`,
    [
      request.kind,
      request.repoName,
      request.title,
      request.institute,
      request.labId || null,
      request.template,
      request.developer || null,
      request.requestedBy,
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

const listRequests = async ({ limit = 100 } = {}, db = { query }) => {
  const { rows } = await db.query(
    `select r.*, l.lab_name
       from repo_requests r
       left join labs l on l.id = r.lab_id
      order by r.created_at desc, r.id desc
      limit $1`,
    [limit]
  );
  return rows.map(toRequest);
};

const findLabById = async (id, db = { query }) => {
  const { rows } = await db.query("select id, lab_name, institute from labs where id = $1", [id]);
  return rows[0] || null;
};

const listLabChoices = async (db = { query }) => {
  const { rows } = await db.query(
    "select id, lab_name, institute from labs order by institute, lab_name"
  );
  return rows.map((r) => ({ id: Number(r.id), name: r.lab_name, institute: r.institute }));
};

module.exports = {
  closeStaleRequests,
  countRecentRequests,
  startRequest,
  finishRequest,
  listRequests,
  findLabById,
  listLabChoices,
  toRequest,
};
