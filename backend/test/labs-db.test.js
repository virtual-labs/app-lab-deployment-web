// Runs against a real PostgreSQL when TEST_DATABASE_URL is set (CI sets it);
// skipped otherwise.
const test = require("node:test");
const assert = require("node:assert/strict");

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : "TEST_DATABASE_URL not set";

let pool;
let controllers;

const fakeRes = () => {
  const res = { statusCode: null, body: null };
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

test.before(async () => {
  if (skip) return;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_SSL = process.env.DATABASE_SSL || "disable";
  process.env.GITHUB_OWNER = "virtual-labs";
  const { getPool } = require("../db/pool");
  const { migrate } = require("../db/migrate");
  pool = getPool();
  await pool.query("drop table if exists repo_requests, hostings, labs, app_users, schema_migrations");
  await migrate(pool, { log: () => {} });
  controllers = require("../controllers/lab");
});

test.after(async () => {
  if (skip) return;
  const { closePool } = require("../db/pool");
  await closePool();
});

test("migrations are recorded and safe to run twice", { skip }, async () => {
  const { migrate } = require("../db/migrate");
  const applied = await migrate(pool, { log: () => {} });
  assert.deepEqual(applied, []);
  const { rows } = await pool.query("select relrowsecurity from pg_class where relname = 'labs'");
  assert.equal(rows[0].relrowsecurity, true);
});

test("add lab creates, then updates the same repo", { skip }, async () => {
  const body = {
    university: "IIT Delhi",
    labName: "Data Structures",
    labLink: "https://ds-iitd.vlabs.ac.in",
    discipline: "Computer Science",
    labURL: "https://github.com/virtual-labs/ds-iitd/",
    descriptorURL: "https://github.com/virtual-labs/ds-iitd/blob/main/lab-descriptor.json",
  };
  let res = fakeRes();
  await controllers.addLab({ body }, res);
  assert.equal(res.body.message, "Lab added successfully");

  res = fakeRes();
  await controllers.addLab({ body: { ...body, labName: "Data Structures I" } }, res);
  assert.equal(res.body.message, "Lab updated successfully");

  const { rows } = await pool.query("select * from labs where repo_name = 'ds-iitd'");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].lab_name, "Data Structures I");
  assert.equal(rows[0].repo_url, "https://github.com/virtual-labs/ds-iitd");
});

test("search matches name, institute, discipline or repo, case-insensitively", { skip }, async () => {
  for (const term of ["structures", "iit delhi", "COMPUTER", "ds-iitd"]) {
    const res = fakeRes();
    await controllers.getLabs({ query: { search: term } }, res);
    assert.equal(res.body.len, 1, term);
    assert.equal(res.body.labs[0].repoName, "ds-iitd");
    assert.equal(res.body.labs[0].university, "IIT Delhi");
  }
  const res = fakeRes();
  await controllers.getLabs({ query: { search: "100%_" } }, res);
  assert.equal(res.body.len, 0);
});

test("recording a hosting sets the live version and shows in Hosting Info", { skip }, async () => {
  const res = fakeRes();
  await controllers.addAnalytics(
    {
      githubUser: { login: "deployer1" },
      body: {
        university: "IIT Delhi",
        repoLink: "https://github.com/virtual-labs/ds-iitd",
        labName: "Data Structures I",
        labLink: "https://ds-iitd.vlabs.ac.in",
        repoName: "ds-iitd",
        latestTag: "v1.0.4",
        prevTag: "v1.0.3",
        hostingURL: "https://github.com/virtual-labs/engineers-forum/issues/9",
        hostingRequester: "Prof. A",
        revert: false,
        hostingRequestDate: "12/01/2026",
        experimentCount: 10,
        phase: "Phase-III",
        remarks: "",
      },
    },
    res
  );
  assert.equal(res.statusCode, 200);

  const list = fakeRes();
  await controllers.getDeployedLabList({}, list);
  const [row] = list.body.deployedLabs;
  assert.equal(row["Current Tag"].text, "v1.0.5");
  assert.equal(row["Current Tag"].link, "https://github.com/virtual-labs/ds-iitd/releases/tag/v1.0.5");
  assert.equal(row["Previous Tag"].text, "v1.0.4");
  assert.equal(row["Lab Name"].link, "https://github.com/virtual-labs/ds-iitd");
  assert.equal(row["Hosting request date"].text, "2026-12-01");
  assert.match(row["Hosting Date"].text, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(row["No.of Experiment"].text, "10");
  assert.equal(row["Hosted By"].text, "deployer1");
  assert.equal(row.Status.text, "Approved");
});

test("a revert sets the previous tag live and marks it Reverted", { skip }, async () => {
  await controllers.addAnalytics(
    {
      body: {
        repoName: "ds-iitd",
        labName: "Data Structures I",
        latestTag: "v1.0.5",
        prevTag: "v1.0.4",
        revert: true,
        experimentCount: "10",
      },
    },
    fakeRes()
  );
  const { rows } = await pool.query("select live_tag, previous_tag, hosting_status, repo_url from labs where repo_name = 'ds-iitd'");
  assert.equal(rows[0].live_tag, "v1.0.4");
  assert.equal(rows[0].previous_tag, "v1.0.5");
  assert.equal(rows[0].hosting_status, "Reverted");
  assert.equal(rows[0].repo_url, "https://github.com/virtual-labs/ds-iitd");
});

test("each hosting and revert is added to the history", { skip }, async () => {
  const { listHostingHistory } = require("../db/labs");
  const history = await listHostingHistory("ds-iitd");
  assert.deepEqual(
    history.map((h) => [h.current_tag, h.status, h.source]),
    [
      ["v1.0.4", "Reverted", "app"],
      ["v1.0.5", "Approved", "app"],
    ]
  );
  assert.equal(history[1].hosted_by, "deployer1");
});

test("a brand-new lab gets a First Hosted Date that later hostings keep", { skip }, async () => {
  // ds-iitd had no hosting before the app's first one, then a revert.
  const { rows } = await pool.query(
    "select first_hosted_on, hosted_on from labs where repo_name = 'ds-iitd'"
  );
  assert.match(rows[0].first_hosted_on, /^\d{4}-\d{2}-\d{2}$/);
  // Pretend it was first hosted long ago; hosting again must not move it.
  await pool.query("update labs set first_hosted_on = '2015-06-01' where repo_name = 'ds-iitd'");
  const { recordHosting } = require("../db/labs");
  await recordHosting({ repoName: "ds-iitd", repoUrl: "https://github.com/virtual-labs/ds-iitd", phase: "Phase-III", liveTag: "v1.0.6", previousTag: "v1.0.4", experimentCount: 10, status: "Approved" });
  const { rows: after } = await pool.query("select first_hosted_on from labs where repo_name = 'ds-iitd'");
  assert.equal(after[0].first_hosted_on, "2015-06-01");
});

test("a lab with earlier hosting history does not get a First Hosted Date by itself", { skip }, async () => {
  const { recordHosting } = require("../db/labs");
  await pool.query(
    `insert into labs (repo_name, repo_url, institute, lab_name) values ('old-lab', 'https://github.com/virtual-labs/old-lab', 'IIT X', 'Old Lab')`
  );
  await pool.query(
    `insert into hostings (lab_id, repo_name, hosted_on, current_tag, source, sheet_row)
     select id, repo_name, '2024-05-01', 'v1.0.0', 'sheet', 9 from labs where repo_name = 'old-lab'`
  );
  await recordHosting({ repoName: "old-lab", repoUrl: "https://github.com/virtual-labs/old-lab", liveTag: "v1.0.1", previousTag: "v1.0.0", status: "Approved" });
  const { rows } = await pool.query("select first_hosted_on from labs where repo_name = 'old-lab'");
  assert.equal(rows[0].first_hosted_on, null);
});

test("the sheet import writes labs and history, and is safe to rerun", { skip }, async () => {
  const { writeImport } = require("../scripts/lib/sheet-import");
  const merged = {
    rows: [
      { repoName: "imp-lab", repoUrl: "https://github.com/virtual-labs/imp-lab", institute: "IIT B", labName: "Imported", sheetRowNumber: 3, liveTag: "v2.0.1", previousTag: "v2.0.0", hostedOn: "2025-03-01", hostingStatus: "Approved", experimentCount: 5 },
    ],
    history: [
      { sheetRow: 2, repoName: "imp-lab", labName: "Imported", hostedOn: "2025-02-01", currentTag: "v2.0.0", status: "Approved" },
      { sheetRow: 3, repoName: "imp-lab", labName: "Imported", hostedOn: "2025-03-01", currentTag: "v2.0.1", previousTag: "v2.0.0", status: "Approved" },
      { sheetRow: 4, repoName: null, labName: "Unknown lab", hostedOn: "2025-03-02", currentTag: "v0.1.0", status: "Approved" },
    ],
  };
  const client = await pool.connect();
  try {
    await writeImport(client, merged);
    await writeImport(client, merged);
  } finally {
    client.release();
  }
  const { rows: found } = await pool.query("select * from labs where repo_name = 'imp-lab'");
  assert.equal(found.length, 1);
  assert.equal(found[0].hosted_on, "2025-03-01");
  const { rows: history } = await pool.query(
    "select lab_id, current_tag from hostings where source = 'sheet' order by sheet_row"
  );
  assert.equal(history.length, 3);
  assert.equal(history[0].lab_id, found[0].id);
  assert.equal(history[2].lab_id, null);
  // Hostings recorded by the app are kept: ds-iitd's three and old-lab's one.
  const { rows: fromApp } = await pool.query("select count(*)::int as n from hostings where source = 'app'");
  assert.equal(fromApp[0].n, 4);
});

// ---------- Users and roles ----------

const express = require("express");
require("express-async-errors");

// The admin API behind a stand-in for sign-in: the test says who is calling.
const startAdminApi = async () => {
  const adminRouter = require("../routes/admin");
  const errorHandler = require("../middleware/error-handler");
  const api = express();
  api.use(express.json());
  api.set("lookupGithubAccount", async (login) => {
    if (login.toLowerCase() === "ghost-user") {
      const { BadRequestError } = require("../errors");
      throw new BadRequestError(`No GitHub user named ${login}`);
    }
    return { login: login.toLowerCase() === "newperson" ? "NewPerson" : login, name: "Test Name", avatarUrl: "" };
  });
  api.use((req, res, next) => {
    req.appUser = { login: req.get("x-test-login"), role: req.get("x-test-role") };
    req.githubToken = "test";
    next();
  });
  api.use("/api/admin", adminRouter);
  api.use(errorHandler);
  const server = await new Promise((resolve) => {
    const s = api.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;
  const call = async (method, path, { as = ["ravikiran2020", "admin"], body } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", "x-test-login": as[0], "x-test-role": as[1] },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  return { call, close: () => server.close() };
};

test("the migration makes ravikiran2020 the first admin", { skip }, async () => {
  const { findActiveUserForSignIn } = require("../db/users");
  const row = await findActiveUserForSignIn({ login: "RaviKiran2020", name: "Ravi", avatarUrl: "a.png" });
  assert.equal(row.role, "admin");
  const { rows } = await pool.query("select github_login, name, last_seen_at from app_users");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].github_login, "RaviKiran2020"); // GitHub's spelling is kept
  assert.equal(rows[0].name, "Ravi");
  assert.ok(rows[0].last_seen_at);
});

test("admins add users, change roles and turn access off", { skip }, async () => {
  const { call, close } = await startAdminApi();
  try {
    let r = await call("POST", "/users", { body: { login: "@newperson", role: "deployer" } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.user.login, "NewPerson");
    assert.equal(r.body.user.addedBy, "ravikiran2020");

    r = await call("POST", "/users", { body: { login: "newPERSON", role: "viewer" } });
    assert.equal(r.status, 400);
    assert.match(r.body.msg, /already a user/);

    r = await call("POST", "/users", { body: { login: "ghost-user", role: "viewer" } });
    assert.equal(r.status, 400);
    assert.match(r.body.msg, /No GitHub user/);

    r = await call("POST", "/users", { body: { login: "bad name", role: "viewer" } });
    assert.equal(r.status, 400);
    r = await call("POST", "/users", { body: { login: "someone", role: "owner" } });
    assert.equal(r.status, 400);

    r = await call("PATCH", "/users/newperson", { body: { role: "viewer" } });
    assert.equal(r.body.user.role, "viewer");
    r = await call("PATCH", "/users/newperson", { body: { active: false } });
    assert.equal(r.body.user.active, false);

    const { findActiveUserForSignIn } = require("../db/users");
    assert.equal(await findActiveUserForSignIn({ login: "newperson" }), null);

    r = await call("GET", "/users");
    assert.deepEqual(r.body.users.map((u) => [u.login, u.role, u.active]), [
      ["RaviKiran2020", "admin", true],
      ["NewPerson", "viewer", false],
    ]);

    r = await call("PATCH", "/users/nobody", { body: { role: "viewer" } });
    assert.equal(r.status, 404);
  } finally {
    close();
  }
});

test("the app always keeps an active admin", { skip }, async () => {
  const { call, close } = await startAdminApi();
  try {
    let r = await call("PATCH", "/users/ravikiran2020", { body: { role: "deployer" } });
    assert.equal(r.status, 400);
    assert.match(r.body.msg, /only admin/);
    r = await call("PATCH", "/users/ravikiran2020", { body: { active: false } });
    assert.equal(r.status, 400);
    r = await call("DELETE", "/users/ravikiran2020");
    assert.equal(r.status, 400);
    assert.match(r.body.msg, /cannot remove yourself/);

    // With a second admin, one admin may step down.
    await call("PATCH", "/users/newperson", { body: { role: "admin", active: true } });
    r = await call("PATCH", "/users/ravikiran2020", { as: ["NewPerson", "admin"], body: { role: "deployer" } });
    assert.equal(r.status, 200);
    r = await call("DELETE", "/users/newperson", { as: ["RaviKiran2020", "deployer"] });
    assert.equal(r.status, 403); // no longer an admin
    // Restore for any later tests.
    await call("PATCH", "/users/ravikiran2020", { as: ["NewPerson", "admin"], body: { role: "admin" } });
    r = await call("DELETE", "/users/newperson");
    assert.equal(r.status, 200);
    assert.equal(r.body.removed, "NewPerson");
  } finally {
    close();
  }
});

test("only admins can use the admin API", { skip }, async () => {
  const { call, close } = await startAdminApi();
  try {
    for (const role of ["deployer", "viewer"]) {
      const r = await call("GET", "/users", { as: ["someone", role] });
      assert.equal(r.status, 403);
    }
  } finally {
    close();
  }
});

test("the dashboard lists hosted labs with domain, phase and times hosted", { skip }, async () => {
  const res = fakeRes();
  await controllers.getDashboard({}, res);
  assert.equal(res.statusCode, 200);
  const ds = res.body.labs.find((l) => l.repoName === "ds-iitd");
  assert.equal(ds.timesHosted, 3); // hosted, reverted, hosted again
  assert.equal(ds.institute, "IIT Delhi");
  assert.equal(ds.phase, "Phase-III");
  assert.equal(ds.experiments, 10);
  assert.match(ds.lastUpdated, /^\d{4}-\d{2}-\d{2}$/);
  const imported = res.body.labs.find((l) => l.repoName === "imp-lab");
  assert.equal(imported.timesHosted, 2);
  assert.ok(res.body.labs.every((l) => l.lastUpdated));
  assert.equal(ds.firstHosted, "2015-06-01");
  assert.equal(imported.firstHosted, "");
});
