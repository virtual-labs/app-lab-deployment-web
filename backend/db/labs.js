const { query } = require("./pool");

// The date the app counts as "today" when it records a hosting.
const APP_TIMEZONE = process.env.APP_TIMEZONE || "Asia/Kolkata";

const escapeLike = (text) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

// Shape the search screen and deploy table already expect.
const toSearchResult = (row) => ({
  university: row.institute,
  labName: row.lab_name,
  labLink: row.lab_url || "",
  discipline: row.discipline || "",
  repoLink: row.repo_url,
  repoName: row.repo_name,
  descriptorLink: row.descriptor_url || "",
  index: Number(row.id),
  // Hosted at least once before (decides the message after a deployment:
  // "hosted" for a new lab, "rehosted" otherwise).
  hostedBefore: Boolean(row.hosted_on || row.live_tag || row.first_hosted_on),
});

const searchLabs = async (term, db = { query }) => {
  const pattern = `%${escapeLike(term)}%`;
  const { rows } = await db.query(
    `select * from labs
      where lab_name ilike $1 or institute ilike $1
         or discipline ilike $1 or repo_name ilike $1
      order by sheet_row_number nulls last, id`,
    [pattern]
  );
  return rows;
};

const findLabByRepo = async (repoName, db = { query }) => {
  const { rows } = await db.query(
    "select * from labs where lower(repo_name) = lower($1)",
    [repoName]
  );
  return rows[0] || null;
};

// Adds a lab, or updates its details if the repo is already listed.
const upsertLab = async (lab, db = { query }) => {
  const { rows } = await db.query(
    `insert into labs (repo_name, repo_url, institute, lab_name, lab_url,
                       discipline, descriptor_url)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (repo_name) do update set
       repo_url = excluded.repo_url,
       institute = excluded.institute,
       lab_name = excluded.lab_name,
       lab_url = excluded.lab_url,
       discipline = excluded.discipline,
       descriptor_url = excluded.descriptor_url,
       updated_at = now()
     returning *, (xmax = 0) as inserted`,
    [
      lab.repoName,
      lab.repoUrl,
      lab.institute,
      lab.labName,
      lab.labUrl || null,
      lab.discipline || null,
      lab.descriptorUrl || null,
    ]
  );
  return rows[0];
};

// Records a successful hosting (or a revert) as the lab's live version.
const recordHosting = async (hosting, db = { query }) => {
  const { rows } = await db.query(
    `insert into labs (repo_name, repo_url, institute, lab_name, lab_url, phase,
                       live_tag, previous_tag, hosted_on, hosted_by,
                       hosting_request_url, hosting_requester,
                       hosting_request_date, remarks, experiment_count,
                       hosting_status)
     values ($1, $2, $3, $4, $5, $6, $7, $8,
             (now() at time zone $16)::date, $9, $10, $11, $12, $13, $14, $15)
     on conflict (repo_name) do update set
       repo_url = coalesce(excluded.repo_url, labs.repo_url),
       lab_url = coalesce(excluded.lab_url, labs.lab_url),
       phase = coalesce(excluded.phase, labs.phase),
       live_tag = excluded.live_tag,
       previous_tag = excluded.previous_tag,
       hosted_on = excluded.hosted_on,
       hosted_by = excluded.hosted_by,
       hosting_request_url = excluded.hosting_request_url,
       hosting_requester = excluded.hosting_requester,
       hosting_request_date = excluded.hosting_request_date,
       remarks = excluded.remarks,
       experiment_count = excluded.experiment_count,
       hosting_status = excluded.hosting_status,
       updated_at = now()
     returning *`,
    [
      hosting.repoName,
      hosting.repoUrl,
      hosting.institute || "",
      hosting.labName || hosting.repoName,
      hosting.labUrl || null,
      hosting.phase || null,
      hosting.liveTag,
      hosting.previousTag || null,
      hosting.hostedBy || null,
      hosting.hostingRequestUrl || null,
      hosting.hostingRequester || null,
      hosting.hostingRequestDate || null,
      hosting.remarks || null,
      Number.isFinite(hosting.experimentCount) ? hosting.experimentCount : null,
      hosting.status,
      APP_TIMEZONE,
    ]
  );
  let lab = rows[0];
  // A lab hosted for the very first time (no earlier hosting at all, from
  // the sheet or the app) gets today's hosting date as its First Hosted Date.
  const { rows: first } = await db.query(
    `update labs set first_hosted_on = hosted_on
      where id = $1 and first_hosted_on is null
        and not exists (select 1 from hostings h where h.lab_id = labs.id)
      returning *`,
    [lab.id]
  );
  if (first[0]) lab = first[0];
  await db.query(
    `insert into hostings (lab_id, repo_name, institute, lab_name, phase,
       hosted_url, remarks, experiment_count, hosting_request_date, hosted_on,
       current_tag, previous_tag, hosting_request_url, requester, hosted_by,
       status, source)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
             $15, $16, 'app')`,
    [
      lab.id,
      lab.repo_name,
      lab.institute,
      lab.lab_name,
      lab.phase,
      lab.lab_url,
      lab.remarks,
      lab.experiment_count,
      lab.hosting_request_date,
      lab.hosted_on,
      lab.live_tag,
      lab.previous_tag,
      lab.hosting_request_url,
      lab.hosting_requester,
      lab.hosted_by,
      lab.hosting_status,
    ]
  );
  return lab;
};

// Every hosted lab with what the Dashboard needs, plus how many times it has
// been hosted (from the full history).
const listDashboardLabs = async (db = { query }) => {
  const { rows } = await db.query(
    `select l.repo_name, l.repo_url, l.lab_name, l.lab_url, l.institute,
            l.discipline, l.phase, l.experiment_count, l.live_tag,
            l.hosted_on::text as hosted_on,
            l.first_hosted_on::text as first_hosted_on,
            l.reported_on::text as reported_on, l.reported_by,
            (select count(*)::int from hostings h where h.lab_id = l.id) as times_hosted
       from labs l
      where l.hosted_on is not null
      order by lower(l.institute), lower(l.lab_name)`
  );
  return rows;
};

// Sets (or clears, with null) a lab's Reported date. Returns the lab's
// new value, or null if there is no such hosted lab.
const setReportedDate = async (repoName, reportedOn, by, db = { query }) => {
  const { rows } = await db.query(
    `update labs
        set reported_on = $2, reported_by = $3, reported_updated_at = now()
      where lower(repo_name) = lower($1) and hosted_on is not null
      returning repo_name, reported_on::text as reported_on, reported_by`,
    [repoName, reportedOn, by]
  );
  return rows[0] || null;
};

// A lab's hostings, newest first.
const listHostingHistory = async (repoName, db = { query }) => {
  const { rows } = await db.query(
    `select * from hostings where lower(repo_name) = lower($1)
      order by hosted_on desc nulls last, id desc`,
    [repoName]
  );
  return rows;
};

const listHostedLabs = async (db = { query }) => {
  const { rows } = await db.query(
    `select * from labs where hosted_on is not null
      order by hosted_on, updated_at`
  );
  return rows;
};

module.exports = {
  searchLabs,
  findLabByRepo,
  upsertLab,
  recordHosting,
  listHostedLabs,
  listHostingHistory,
  listDashboardLabs,
  setReportedDate,
  toSearchResult,
  escapeLike,
};
