const test = require("node:test");
const assert = require("node:assert/strict");
const { requireRole, requireAnyRole } = require("../middleware/require-role");
const { hasRole, ROLES } = require("../db/users");

const passes = (middleware, role) => {
  let ok = false;
  middleware({ appUser: role ? { login: "x", role } : undefined }, {}, () => {
    ok = true;
  });
  return ok;
};

test("a Reporter is a Viewer, never a Deployer or Admin", () => {
  assert.ok(ROLES.includes("reporter"));
  assert.equal(hasRole("reporter", "viewer"), true);
  assert.equal(hasRole("reporter", "deployer"), false);
  assert.equal(hasRole("reporter", "admin"), false);
  assert.equal(passes(requireRole("viewer"), "reporter"), true);
  assert.throws(() => passes(requireRole("deployer"), "reporter"), { statusCode: 403 });
});

test("only Admins and Reporters may edit the Reported date", () => {
  const editors = requireAnyRole("admin", "reporter");
  assert.equal(passes(editors, "admin"), true);
  assert.equal(passes(editors, "reporter"), true);
  for (const role of ["deployer", "viewer", undefined]) {
    assert.throws(() => passes(editors, role), { statusCode: 403, message: /Admin, Reporter/ }, String(role));
  }
});

// ---------- against a real database ----------

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : "TEST_DATABASE_URL not set";
let pool;
let lab;

const fakeRes = () => {
  const res = {};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};
const req = (body, login = "reporter-one") => ({ body, appUser: { login, role: "reporter" } });

test.before(async () => {
  if (skip) return;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_SSL = process.env.DATABASE_SSL || "disable";
  const { getPool } = require("../db/pool");
  const { migrate } = require("../db/migrate");
  pool = getPool();
  await pool.query("drop table if exists repo_requests, hostings, labs, app_users, schema_migrations");
  await migrate(pool, { log: () => {} });
  lab = require("../controllers/lab");
  const { recordHosting } = require("../db/labs");
  await recordHosting({ repoName: "ds-iitd", repoUrl: "https://github.com/virtual-labs/ds-iitd", phase: "Phase-III", liveTag: "v1.0.1", previousTag: "v1.0.0", experimentCount: 10, status: "Approved" });
});

test.after(async () => {
  if (skip) return;
  const { closePool } = require("../db/pool");
  await closePool();
});

test("the reporter role can be stored", { skip }, async () => {
  await pool.query("insert into app_users (github_login, role, added_by) values ('reporter-one', 'reporter', 't')");
  await assert.rejects(pool.query("insert into app_users (github_login, role, added_by) values ('x1', 'owner', 't')"));
});

test("sets, shows, and clears a lab's Reported date, recording who", { skip }, async () => {
  const res = fakeRes();
  await lab.updateReportedDate(req({ repoName: "DS-IITD", reportedOn: "2024-05-17" }), res);
  assert.deepEqual(res.body, { repoName: "ds-iitd", reportedOn: "2024-05-17" });
  const { rows } = await pool.query("select reported_on::text d, reported_by, reported_updated_at from labs where repo_name = 'ds-iitd'");
  assert.equal(rows[0].d, "2024-05-17");
  assert.equal(rows[0].reported_by, "reporter-one");
  assert.ok(rows[0].reported_updated_at);

  const dash = fakeRes();
  await lab.getDashboard({}, dash);
  assert.equal(dash.body.labs.find((l) => l.repoName === "ds-iitd").reportedOn, "2024-05-17");

  const cleared = fakeRes();
  await lab.updateReportedDate(req({ repoName: "ds-iitd", reportedOn: null }), cleared);
  assert.equal(cleared.body.reportedOn, "");
});

test("refuses bad, future and unknown values", { skip }, async () => {
  for (const reportedOn of ["2024-02-30", "17-05-2024", "2024-5-1", "yesterday", "1999-12-31"]) {
    await assert.rejects(lab.updateReportedDate(req({ repoName: "ds-iitd", reportedOn }), fakeRes()), { statusCode: 400 }, reportedOn);
  }
  await assert.rejects(lab.updateReportedDate(req({ repoName: "ds-iitd", reportedOn: "2099-01-01" }), fakeRes()), {
    statusCode: 400,
    message: /future/,
  });
  await assert.rejects(lab.updateReportedDate(req({ repoName: "no-such-lab", reportedOn: "2024-01-01" }), fakeRes()), { statusCode: 404 });
  await assert.rejects(lab.updateReportedDate(req({ reportedOn: "2024-01-01" }), fakeRes()), { statusCode: 400 });
});
