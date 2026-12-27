const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { parseLabIssue, buildLab, toInitials, toLabShortName, suggestBaseUrl, experimentShortName, toHtmlText } = require("../github/lab-repo");

const issue = fs.readFileSync(path.join(__dirname, "fixtures/issue-1221.md"), "utf8");
// lab-techniques-virology-iitg's lab-descriptor.json as first written from
// that issue (5 Nov 2026), before experiment 4 was retagged.
const real = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/lab-techniques-virology-iitg.json"), "utf8"));

test("issue #1221 gives exactly the descriptor that was made by hand", () => {
  const fields = parseLabIssue(issue);
  assert.equal(fields.labName, "Techniques in Virology");
  assert.equal(fields.phase, "3-ext");
  assert.equal(fields.broadArea, "BIO");
  assert.equal(fields.institute, "IITG");
  assert.equal(fields.experiments.length, 10);
  assert.deepEqual(fields.notes, []);
  const built = buildLab(fields);
  assert.equal(built.ok, true, built.problems.join("; "));
  assert.deepEqual(built.descriptor, real);
  assert.deepEqual(Object.keys(built.descriptor), Object.keys(real));
  assert.equal(built.repoName, "lab-techniques-virology-iitg");
  assert.equal(built.baseUrl, "tiv-iitg.vlabs.ac.in");
  assert.equal(built.description, "This repository contains lab content of Techniques in Virology Virtual Lab IITG.");
  assert.deepEqual(JSON.parse(built.content), real);
});

test("Windows line endings in the issue make no difference", () => {
  const built = buildLab(parseLabIssue(issue.replace(/\n/g, "\r\n")));
  assert.deepEqual(built.descriptor, real);
});

test("names and base addresses follow the existing labs", () => {
  const cases = [
    ["Techniques in Virology", "IITG", "techniques-virology", "tiv-iitg.vlabs.ac.in"],
    ["Basic Chemistry Laboratory-I", "IITK", "basic-chemistry-i", "bc1-iitk.vlabs.ac.in"],
    ["Project and System Engineering and Management - II", "COEP", "project-system-engineering-management-ii", "psem2-coep.vlabs.ac.in"],
    ["Control Engineering", "DLBG", "control-engineering", "ce-dei.vlabs.ac.in"],
    ["Biochemistry Virtual Lab", "DLBG", "biochemistry", "biochemistry-dei.vlabs.ac.in"],
  ];
  for (const [name, inst, short, base] of cases) {
    assert.equal(toLabShortName(name, ""), short, name);
    assert.equal(suggestBaseUrl(name, inst), base, name);
  }
  assert.equal(toInitials("Internet of Things Virtual Lab"), "iot");
  assert.equal(experimentShortName("exp-qunatification-virus-pcr-iitg"), "qunatification-virus-pcr");
  assert.equal(experimentShortName("exp-voltage-sag-due-dei"), "voltage-sag-due");
});

test("bullets become an HTML list after the paragraph", () => {
  assert.equal(toHtmlText(["Aim.", "", "- One", "", "- Two"]), "Aim.\n\n<ul><li>One</li><li>Two</li></ul>");
  assert.equal(toHtmlText(["Just text", "on two lines."]), "Just text on two lines.");
});

test("a row without a tag, a repository outside the organization, or a repeat is refused", () => {
  const fields = parseLabIssue(issue);
  const bad = {
    ...fields,
    experiments: [
      { name: "A", repo: "exp-a-iitg", tag: "" },
      { name: "B", repo: "https://github.com/someone/exp-b-iitg", tag: "v1.0.0" },
      { name: "C", repo: "exp-c-iitg", tag: "v1.0.0" },
      { name: "C again", repo: "exp-c-iitg", tag: "v1.0.0" },
    ],
  };
  const built = buildLab(bad);
  assert.equal(built.ok, false);
  assert.ok(built.problems.some((p) => /Experiment 1: enter its tag/.test(p)));
  assert.ok(built.problems.some((p) => /Experiment 2: the repository must be in virtual-labs/.test(p)));
  assert.ok(built.problems.some((p) => /Experiment 4: exp-c-iitg is listed twice/.test(p)));
  assert.equal(buildLab({ ...fields, phase: "4" }).ok, false);
  assert.equal(buildLab({ ...fields, broadArea: "ART" }).ok, false);
  assert.equal(buildLab({ ...fields, baseUrl: "evil.example.com" }).ok, false);
  assert.equal(buildLab({ ...fields, shortName: "Bad Name" }).ok, false);
});

test("'Main' alone in the Branch/Tag column is not a tag", () => {
  const body = issue.replace("Main/v1.0.0  |\n| 2", "Main  |\n| 2");
  const fields = parseLabIssue(body);
  assert.equal(fields.experiments[0].tag, "");
});

// ---------- the whole flow, with a simulated GitHub and a real database ----------

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : "TEST_DATABASE_URL not set";
let pool;
let labs;

const fakeRes = () => {
  const res = {};
  res.status = (c) => {
    res.statusCode = c;
    return res;
  };
  res.json = (b) => {
    res.body = b;
    return res;
  };
  return res;
};

const fakeGithub = ({ missingRepos = [], missingTags = [], existing = [], body = issue } = {}) => {
  const log = [];
  return {
    log,
    readIssue: async (repo, number) => {
      log.push(["issue", repo, number]);
      return { title: "Lab hosting request", body, url: `https://github.com/virtual-labs/${repo}/issues/${number}`, state: "open" };
    },
    repoExists: async (repo) => existing.includes(repo) || (repo.startsWith("exp-") && !missingRepos.includes(repo)),
    tagExists: async (repo, tag) => !missingTags.includes(`${repo}@${tag}`),
    generateFromTemplate: async ({ template, repo, description }) => {
      log.push(["generate", template, repo, description]);
      return { url: `https://github.com/virtual-labs/${repo}`, defaultBranch: "main" };
    },
    waitForBranch: async (repo, branch) => {
      log.push(["wait", repo, branch]);
      return "abc";
    },
    replaceFile: async (repo, file, content, message, opts) => {
      log.push(["write", repo, file, message, opts.branch]);
      log.content = content;
    },
  };
};

const ISSUE_URL = "https://github.com/virtual-labs/engineers-forum/issues/1221";
const reqWith = (ops, body = {}, login = "admin-one") => ({ body, appUser: { login, role: "admin" }, app: { get: (n) => (n === "repoOps" ? ops : undefined) } });

test.before(async () => {
  if (skip) return;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_SSL = process.env.DATABASE_SSL || "disable";
  process.env.GITHUB_OWNER = "virtual-labs";
  const { getPool } = require("../db/pool");
  const { migrate } = require("../db/migrate");
  pool = getPool();
  await migrate(pool, { log: () => {} });
  labs = require("../controllers/lab-repos");
});

test.beforeEach(async () => {
  if (skip) return;
  await pool.query("delete from repo_requests");
});

test.after(async () => {
  if (skip) return;
  const { closePool } = require("../db/pool");
  await closePool();
});

const formFromIssue = async (gh) => {
  const res = fakeRes();
  await labs.readLabIssue(reqWith(gh, { issueUrl: ISSUE_URL }), res);
  return { ...res.body.fields, issueUrl: ISSUE_URL };
};

test("reads the issue and fills the form", { skip }, async () => {
  const gh = fakeGithub();
  const form = await formFromIssue(gh);
  assert.deepEqual(gh.log, [["issue", "engineers-forum", 1221]]);
  assert.equal(form.labName, "Techniques in Virology");
  assert.equal(form.shortName, "techniques-virology");
  assert.equal(form.baseUrl, "tiv-iitg.vlabs.ac.in");
  await assert.rejects(labs.readLabIssue(reqWith(gh, { issueUrl: "https://github.com/someone/x/issues/1" }), fakeRes()), {
    statusCode: 400,
    message: /Only issues in virtual-labs/,
  });
});

test("the check passes for issue #1221 and shows the descriptor", { skip }, async () => {
  const gh = fakeGithub();
  const form = await formFromIssue(gh);
  const res = fakeRes();
  await labs.checkLab(reqWith(gh, form), res);
  assert.equal(res.body.ok, true, res.body.problems.join("; "));
  assert.equal(res.body.experiments.length, 10);
  assert.deepEqual(JSON.parse(res.body.content), real);
});

test("a missing tag or experiment repository blocks creation", { skip }, async () => {
  const gh = fakeGithub({ missingTags: ["exp-plaque-assay-iitg@v1.0.0"], missingRepos: ["exp-western-blot-iitg"] });
  const form = await formFromIssue(gh);
  const res = fakeRes();
  await labs.checkLab(reqWith(gh, form), res);
  assert.equal(res.body.ok, false);
  assert.deepEqual(res.body.problems, [
    "Experiment 4: exp-plaque-assay-iitg has no tag v1.0.0",
    "Experiment 9: exp-western-blot-iitg does not exist in virtual-labs",
  ]);
  await assert.rejects(labs.createLab(reqWith(gh, form), fakeRes()), { statusCode: 409, message: /Nothing was created/ });
  assert.ok(!gh.log.some((l) => l[0] === "generate"));
  const { rows } = await pool.query("select count(*)::int n from repo_requests");
  assert.equal(rows[0].n, 0);
});

test("creates the repository from the lab template and writes the descriptor in one commit", { skip }, async () => {
  const gh = fakeGithub();
  const form = await formFromIssue(gh);
  const res = fakeRes();
  await labs.createLab(reqWith(gh, form), res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.request.status, "created");
  assert.equal(res.body.request.kind, "lab");
  assert.equal(res.body.request.baseUrl, "tiv-iitg.vlabs.ac.in");
  assert.deepEqual(res.body.request.developers, []);
  assert.deepEqual(gh.log.slice(1), [
    ["generate", "ph3-lab-template", "lab-techniques-virology-iitg", "This repository contains lab content of Techniques in Virology Virtual Lab IITG."],
    ["wait", "lab-techniques-virology-iitg", "main"],
    ["write", "lab-techniques-virology-iitg", "lab-descriptor.json", "Lab descriptor for Techniques in Virology", "main"],
  ]);
  assert.deepEqual(JSON.parse(gh.log.content), real);
  const { rows } = await pool.query("select descriptor from repo_requests");
  assert.deepEqual(rows[0].descriptor, real);

  // The same base address cannot be used again.
  const again = fakeRes();
  await labs.checkLab(reqWith(fakeGithub(), { ...form, shortName: "virology-techniques" }), again);
  assert.ok(again.body.problems.some((p) => /tiv-iitg\.vlabs\.ac\.in is already used by lab-techniques-virology-iitg/.test(p)));
});

test("an existing lab repository name is refused", { skip }, async () => {
  const gh = fakeGithub({ existing: ["lab-techniques-virology-iitg"] });
  const form = await formFromIssue(gh);
  const res = fakeRes();
  await labs.checkLab(reqWith(gh, form), res);
  assert.ok(res.body.problems.includes("lab-techniques-virology-iitg already exists in virtual-labs"));
});

test("a base address used by a hosted lab is refused", { skip }, async () => {
  await pool.query(
    `insert into labs (repo_name, repo_url, institute, lab_name, lab_url) values ('lab-old-iitg', 'https://github.com/virtual-labs/lab-old-iitg', 'IITG', 'Old', 'https://tiv-iitg.vlabs.ac.in/')
     on conflict (repo_name) do nothing`
  );
  const gh = fakeGithub();
  const form = await formFromIssue(gh);
  const res = fakeRes();
  await labs.checkLab(reqWith(gh, form), res);
  assert.ok(res.body.problems.includes("tiv-iitg.vlabs.ac.in is already used by lab-old-iitg"));
  await pool.query("delete from labs where repo_name = 'lab-old-iitg'");
});

test("the GitHub calls for labs: issue, tag, and the descriptor write", async () => {
  const { createRepoOps } = require("../github/repo-ops");
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const calls = [];
  let contentTries = 0;
  const fetch = async (u, o) => {
    const call = `${o.method} ${u.replace("https://api.github.com", "")}`;
    calls.push(call);
    if (call === "GET /repos/virtual-labs/engineers-forum/issues/1221") return answer(200, { title: "T", body: "B", html_url: "h", state: "open" });
    if (call === "GET /repos/virtual-labs/exp-a-iitg/git/ref/tags/v1.0.0") return answer(200, { ref: "refs/tags/v1.0.0" });
    if (call === "GET /repos/virtual-labs/exp-a-iitg/git/ref/tags/v9.9.9") return answer(404, { message: "Not Found" });
    if (call.startsWith("GET /repos/virtual-labs/lab-x-iitg/contents/lab-descriptor.json")) {
      contentTries += 1;
      return contentTries < 2 ? answer(404, { message: "Not Found" }) : answer(200, { sha: "oldsha" });
    }
    if (call === "PUT /repos/virtual-labs/lab-x-iitg/contents/lab-descriptor.json") {
      const sent = JSON.parse(o.body);
      assert.equal(sent.sha, "oldsha");
      assert.equal(sent.branch, "main");
      assert.equal(Buffer.from(sent.content, "base64").toString(), '{"a":1}\n');
      return answer(200, { commit: { sha: "newsha" } });
    }
    return answer(500, { message: `unexpected ${call}` });
  };
  const ops = createRepoOps({ owner: "virtual-labs", getToken: async () => "t", sleep: async () => {}, fetch });
  assert.deepEqual(await ops.readIssue("engineers-forum", 1221), { title: "T", body: "B", url: "h", state: "open" });
  assert.equal(await ops.tagExists("exp-a-iitg", "v1.0.0"), true);
  assert.equal(await ops.tagExists("exp-a-iitg", "v9.9.9"), false);
  assert.deepEqual(await ops.replaceFile("lab-x-iitg", "lab-descriptor.json", '{"a":1}\n', "msg"), { commit: "newsha" });
  assert.ok(calls.every((c) => !c.startsWith("DELETE")));
});
