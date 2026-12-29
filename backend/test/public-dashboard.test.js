const test = require("node:test");
const assert = require("node:assert/strict");

// The public Dashboard data: open without signing in, read-only, and with no
// person's name in it; every other API still needs a sign-in.
const url = process.env.TEST_DATABASE_URL;
const skip = !url && "set TEST_DATABASE_URL to an empty database to run";

let server;
let base;
let pool;

test.before(async () => {
  if (skip) return;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_SSL = process.env.DATABASE_SSL || "disable";
  // Placeholders so the app starts; no GitHub call is made by these tests.
  process.env.GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || "test-client";
  process.env.GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || "test-only";
  const { getPool } = require("../db/pool");
  const { migrate } = require("../db/migrate");
  pool = getPool();
  await pool.query("drop table if exists repo_requests, hostings, labs, app_users, schema_migrations");
  await migrate(pool, { log: () => {} });
  const { recordHosting } = require("../db/labs");
  await recordHosting({ repoName: "ds-iitd", repoUrl: "https://github.com/virtual-labs/ds-iitd", phase: "Phase-III", liveTag: "v1.0.1", previousTag: "v1.0.0", experimentCount: 10, status: "Approved", hostedBy: "deployer-one", hostingRequester: "Requester Name" });
  await pool.query("update labs set reported_on = '2026-01-05', reported_by = 'reporter-one'");
  const app = require("../app");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (skip) return;
  await new Promise((resolve) => server.close(resolve));
  const { closePool } = require("../db/pool");
  await closePool();
});

test("anyone can read the public Dashboard data, without names", { skip }, async () => {
  require("../routes/public").clearCache();
  const res = await fetch(`${base}/api/public/dashboard`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control") || "", /max-age=60/);
  const { labs } = await res.json();
  assert.equal(labs.length, 1);
  assert.equal(labs[0].repoName, "ds-iitd");
  assert.equal(labs[0].experiments, 10);
  assert.equal(labs[0].reportedOn, "2026-01-05");
  const text = JSON.stringify(labs);
  for (const name of ["reporter-one", "deployer-one", "Requester Name"]) assert.ok(!text.includes(name), name);
});

test("the public API only reads", { skip }, async () => {
  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    const res = await fetch(`${base}/api/public/dashboard`, { method });
    assert.equal(res.status, 404, method);
  }
});

test("everything else still needs a sign-in", { skip }, async () => {
  for (const path of ["/api/lab/dashboard", "/api/lab", "/api/lab/get_deployed_lab_list", "/api/user", "/api/admin/users", "/api/repos/requests"]) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 401, path);
  }
  const res = await fetch(`${base}/api/lab/dashboard/reported-date`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(res.status, 401);
});
