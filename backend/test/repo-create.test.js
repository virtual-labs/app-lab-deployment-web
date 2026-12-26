const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { buildExperimentRepo, toShortName, parseTopics, parseIssueUrl } = require("../github/repo-names");
const { createAppAuth, createAppJwt, readPrivateKey, describeGithubError } = require("../github/app-auth");

// ---------- names ----------

test("builds exp-<short>-<institute> from the experiment name", () => {
  const r = buildExperimentRepo({ title: "Bubble Sort", institute: "IIITH", labName: "Lab" });
  assert.equal(r.ok, true);
  assert.equal(r.repoName, "exp-bubble-sort-iiith");
  assert.equal(r.description, "This experiment belongs to Lab . Full Name: Bubble Sort");
  assert.equal(buildExperimentRepo({ title: "Ohm's Law", institute: "dlbg", labName: "Lab" }).repoName, "exp-ohm-law-dei");
  assert.equal(buildExperimentRepo({ title: "Exp Bubble Sort", institute: "IIITH", labName: "Lab" }).repoName, "exp-bubble-sort-iiith");
  assert.equal(buildExperimentRepo({ title: "Bubble Sort IIITH", institute: "IIITH", labName: "Lab" }).repoName, "exp-bubble-sort-iiith");
  assert.equal(toShortName("  Heat & Mass   Transfer (II) "), "heat-mass-transfer");
});

test("strips list numbering, including Roman numerals, and keeps two or three meaningful words", () => {
  const name = (title) => buildExperimentRepo({ title, institute: "IITR", labName: "Optical Lab" });
  const cases = [
    ["I. Characterization of Laser Diode Light- Current (L-I) and Spectral Profiles", "exp-laser-diode-light-iitr"],
    ["II. Measurement of Attenuation and Bending Losses in Single-Mode vs Multi-Mode Fibers", "exp-attenuation-bending-losses-iitr"],
    ["III. Analysis of Chromatic and Polarization Mode Dispersion (PMD) in High-Speed Links", "exp-chromatic-polarization-mode-iitr"],
    ["IV. Wavelength Division Multiplexing (WDM) and De-multiplexing Design", "exp-wavelength-division-multiplexing-iitr"],
    ["V. Performance Analysis of Optical Amplifiers (EDFA)", "exp-optical-amplifiers-edfa-iitr"],
    ["VI. Optical Time-Domain Reflectometry (OTDR) Signature Interpretation", "exp-optical-time-domain-iitr"],
    ["VII. Characterization and Noise Evaluation of Avalanche Photodiodes (APD)", "exp-noise-avalanche-photodiodes-iitr"],
    ["1. Bubble Sort", "exp-bubble-sort-iitr"],
    ["(2) Merge Sort", "exp-merge-sort-iitr"],
    ["3-D Printing Basics", "exp-3d-printing-iitr"],
    ["X-ray Diffraction", "exp-xray-diffraction-iitr"],
    ["Vacuum Pump", "exp-vacuum-pump-iitr"],
    ["Analysis", "exp-analysis-iitr"],
  ];
  for (const [title, repo] of cases) assert.equal(name(title).repoName, repo, title);
  // The description keeps the full name, without the numbering.
  assert.equal(
    name("V. Performance Analysis of Optical Amplifiers (EDFA)").description,
    "This experiment belongs to Optical Lab . Full Name: Performance Analysis of Optical Amplifiers (EDFA)"
  );
  for (const [title, repo] of cases) assert.ok(repo.split("-").length <= 5, repo);
});

test("uses an edited short name, and refuses bad ones", () => {
  assert.equal(buildExperimentRepo({ title: "Bubble Sort", shortName: "bsort", institute: "IITB", labName: "Lab" }).repoName, "exp-bsort-iitb");
  for (const bad of ["Bad", "a", "two--hyphens", "-lead", "trail-", "with space", "../x", "a_b", "x".repeat(61), "exp-bubble", "bubble-iiith", "four-words-are-too-many"]) {
    const r = buildExperimentRepo({ title: "T", shortName: bad, institute: "IIITH", labName: "Lab" });
    assert.equal(r.ok, false, bad);
  }
  assert.equal(buildExperimentRepo({ title: "", institute: "IIITH", labName: "Lab" }).ok, false);
  assert.equal(buildExperimentRepo({ title: "x".repeat(121), institute: "IIITH", labName: "Lab" }).ok, false);
  assert.equal(buildExperimentRepo({ title: "Bubble", institute: "MIT", labName: "Lab" }).ok, false);
});

test("name checks stay fast on hostile input", () => {
  const start = Date.now();
  buildExperimentRepo({ title: "a-".repeat(50000) + "!", institute: "IIITH", labName: "Lab" });
  buildExperimentRepo({ title: "t", shortName: "a-".repeat(50000) + "!", institute: "IIITH", labName: "Lab" });
  assert.ok(Date.now() - start < 200);
});

test("strips control characters from the title", () => {
  const r = buildExperimentRepo({ title: "Line\none\u0007\tTwo", institute: "IITD", labName: "Lab" });
  assert.equal(r.title, "Line one Two");
});

test("topics follow GitHub's rules", () => {
  assert.deepEqual(parseTopics("iitk, phase-4").topics, ["iitk", "phase-4"]);
  assert.deepEqual(parseTopics(" IITK ,Phase 4, iitk, ,").topics, ["iitk", "phase-4"]);
  assert.deepEqual(parseTopics("").topics, []);
  assert.equal(parseTopics("x".repeat(51)).ok, false);
  assert.equal(parseTopics(Array.from({ length: 21 }, (_, i) => `t${i}`).join(",")).ok, false);
});

test("the issue link must be a GitHub issue", () => {
  assert.equal(parseIssueUrl("https://github.com/virtual-labs/engineers-forum/issues/1235/").url, "https://github.com/virtual-labs/engineers-forum/issues/1235");
  for (const bad of ["", "github.com/a/b/issues/1", "https://github.com/a/b/pull/1", "https://evil.com/a/b/issues/1", "javascript:alert(1)"]) {
    assert.equal(parseIssueUrl(bad).ok, false, bad);
  }
});

test("the lab name is required and used in the description", () => {
  assert.equal(buildExperimentRepo({ title: "Bubble Sort", institute: "IIITH" }).ok, false);
  assert.equal(
    buildExperimentRepo({ title: "Bubble Sort", institute: "DLBG", labName: "  Data   Structures Lab " }).description,
    "This experiment belongs to Data Structures Lab . Full Name: Bubble Sort"
  );
});

// ---------- GitHub App sign-in ----------

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs1", format: "pem" });

test("signs a JWT GitHub can verify", () => {
  const jwt = createAppJwt({ appId: 123, privateKey, now: 1_700_000_000_000 });
  const [h, p, s] = jwt.split(".");
  assert.equal(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, "base64url")), true);
  const payload = JSON.parse(Buffer.from(p, "base64url").toString());
  assert.equal(payload.iss, "123");
  assert.equal(payload.exp - payload.iat, 600);
});

test("reads the key as PEM, with \\n escapes, or base64", () => {
  assert.ok(readPrivateKey(pem));
  assert.ok(readPrivateKey(pem.replace(/\n/g, "\\n")));
  assert.ok(readPrivateKey(Buffer.from(pem).toString("base64")));
  assert.throws(() => readPrivateKey("not a key"), (e) => !e.message.includes("not a key"));
});

test("gets an installation token once and reuses it until near expiry", async () => {
  let now = Date.parse("2026-12-24T10:00:00Z");
  const calls = [];
  const http = {
    request: async (config) => {
      calls.push(config.url);
      if (config.url.endsWith("/orgs/virtual-labs/installation")) return { data: { id: 42 } };
      return { data: { token: `tok-${calls.length}`, expires_at: new Date(now + 3600_000).toISOString() } };
    },
  };
  const auth = createAppAuth({
    env: { GITHUB_APP_ID: "7", GITHUB_APP_PRIVATE_KEY: pem, GITHUB_OWNER: "virtual-labs" },
    http,
    clock: () => now,
  });
  const first = await auth.getToken();
  assert.equal(await auth.getToken(), first);
  assert.deepEqual(calls, [
    "https://api.github.com/orgs/virtual-labs/installation",
    "https://api.github.com/app/installations/42/access_tokens",
  ]);
  now += 56 * 60 * 1000; // within 5 minutes of expiry
  assert.notEqual(await auth.getToken(), first);
});

test("GitHub errors carry status and message only, never headers or tokens", () => {
  const error = {
    status: 401,
    response: { status: 401, data: { message: "Bad credentials" }, headers: { authorization: "Bearer SECRET" } },
    request: { headers: { authorization: "token SECRET" } },
  };
  const text = describeGithubError(error);
  assert.equal(text, "GitHub answered 401: Bad credentials");
  assert.ok(!text.includes("SECRET"));
});

// ---------- the whole flow, against a real database ----------

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : "TEST_DATABASE_URL not set";
let pool;
let repos;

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

const SECRET = "ghs_THIS_MUST_NEVER_BE_LOGGED";

// A pretend GitHub that records what was asked of it.
const fakeGithub = ({ existing = [], failGenerate = false, failInvite = false, people = ["dev-person", "second-dev"], ghPages = [], pagesOn = [] } = {}) => {
  const made = new Set(existing);
  const log = [];
  return {
    log,
    repoExists: async (repo) => made.has(repo),
    generateFromTemplate: async ({ template, repo, description }) => {
      log.push(["generate", template, repo, description]);
      if (failGenerate) throw new Error(`Creating the repository from the template failed. GitHub answered 422: ${SECRET.slice(0, 0)}Template not found`);
      made.add(repo);
      return { url: `https://github.com/virtual-labs/${repo}`, defaultBranch: "main" };
    },
    waitForBranch: async (repo, branch) => {
      log.push(["wait", repo, branch]);
      return "abc123";
    },
    createBranch: async (repo, branch, sha) => {
      log.push(["branch", repo, branch, sha]);
      return "created";
    },
    branchExists: async (repo, branch) => branch === "gh-pages" && ghPages.includes(repo),
    setHomepage: async (repo, url) => {
      log.push(["homepage", repo, url]);
    },
    enablePages: async (repo) => {
      log.push(["pages", repo]);
      return { url: `https://virtual-labs.github.io/${repo}/`, already: pagesOn.includes(repo) };
    },
    setTopics: async (repo, names) => {
      log.push(["topics", repo, names]);
    },
    findPerson: async (login) =>
      people.includes(login.toLowerCase()) ? { login: login.toLowerCase(), name: "Dev", avatarUrl: "" } : null,
    inviteDeveloper: async (repo, login) => {
      log.push(["invite", repo, login]);
      if (failInvite) throw new Error("Inviting the developer failed. GitHub answered 403: Forbidden");
    },
  };
};

const ISSUE = "https://github.com/virtual-labs/engineers-forum/issues/1235";
const common = { labName: "Data Structures Lab", issueUrl: ISSUE };

const reqWith = (ops, { body = {}, query = {}, params = {}, login = "admin-one" } = {}) => ({
  body,
  query,
  params,
  appUser: { login, role: "admin" },
  app: { get: (name) => (name === "repoOps" ? ops : undefined) },
});

test.before(async () => {
  if (skip) return;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_SSL = process.env.DATABASE_SSL || "disable";
  process.env.GITHUB_OWNER = "virtual-labs";
  const { getPool } = require("../db/pool");
  const { migrate } = require("../db/migrate");
  pool = getPool();
  await migrate(pool, { log: () => {} });
  repos = require("../controllers/repos");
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

test("creates the repository, the dev and testing branches, and invites the developer", { skip }, async () => {
  const gh = fakeGithub();
  const res = fakeRes();
  await repos.createExperiment(
    reqWith(gh, { body: { ...common, title: "Bubble Sort", institute: "IIITH", developers: "@Dev-Person, second-dev", topics: "IIITH, Phase 4" } }),
    res
  );
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.request.status, "created");
  assert.equal(res.body.request.repoUrl, "https://github.com/virtual-labs/exp-bubble-sort-iiith");
  assert.deepEqual(res.body.request.developers, ["dev-person", "second-dev"]);
  assert.deepEqual(res.body.request.topics, ["iiith", "phase-4"]);
  assert.equal(res.body.request.issueUrl, ISSUE);
  assert.equal(res.body.request.labName, "Data Structures Lab");
  assert.equal(res.body.request.pagesUrl, null); // no gh-pages yet
  assert.deepEqual(gh.log, [
    ["generate", "ph3-exp-template", "exp-bubble-sort-iiith", "This experiment belongs to Data Structures Lab . Full Name: Bubble Sort"],
    ["wait", "exp-bubble-sort-iiith", "main"],
    ["branch", "exp-bubble-sort-iiith", "testing", "abc123"],
    ["wait", "exp-bubble-sort-iiith", "testing"],
    ["branch", "exp-bubble-sort-iiith", "dev", "abc123"],
    ["homepage", "exp-bubble-sort-iiith", "https://virtual-labs.github.io/exp-bubble-sort-iiith/"],
    ["topics", "exp-bubble-sort-iiith", ["iiith", "phase-4"]],
    ["invite", "exp-bubble-sort-iiith", "dev-person"],
    ["invite", "exp-bubble-sort-iiith", "second-dev"],
  ]);
  const list = fakeRes();
  await repos.listRequests(reqWith(gh), list);
  assert.equal(list.body.requests.length, 1);
  assert.equal(list.body.requests[0].requestedBy, "admin-one");
});

test("refuses a name that already exists on GitHub, and records it", { skip }, async () => {
  const gh = fakeGithub({ existing: ["exp-bubble-sort-iiith"] });
  await assert.rejects(
    repos.createExperiment(reqWith(gh, { body: { ...common, title: "Bubble Sort", institute: "IIITH" } }), fakeRes()),
    { statusCode: 409 }
  );
  assert.equal(gh.log.length, 0);
  const { rows } = await pool.query("select status, error from repo_requests");
  assert.deepEqual(rows, [{ status: "failed", error: "A repository with this name already exists" }]);
});

test("a second request for the same name is refused while the first is live", { skip }, async () => {
  const gh = fakeGithub();
  await repos.createExperiment(reqWith(gh, { body: { ...common, title: "Bubble Sort", institute: "IIITH" } }), fakeRes());
  await assert.rejects(
    repos.createExperiment(reqWith(gh, { body: { ...common, title: "bubble sort", institute: "iiith" } }), fakeRes()),
    { statusCode: 409 }
  );
});

test("when the template step fails nothing is created and the request is failed", { skip }, async () => {
  const gh = fakeGithub({ failGenerate: true });
  await assert.rejects(
    repos.createExperiment(reqWith(gh, { body: { ...common, title: "Merge Sort", institute: "IIITH" } }), fakeRes()),
    { statusCode: 502, message: /Nothing was created/ }
  );
  const { rows } = await pool.query("select status from repo_requests");
  assert.equal(rows[0].status, "failed");
  // The name can be tried again after a failure.
  await repos.createExperiment(reqWith(fakeGithub(), { body: { ...common, title: "Merge Sort", institute: "IIITH" } }), fakeRes());
});

test("a failed invite leaves the repository and reports it as partial", { skip }, async () => {
  const res = fakeRes();
  await repos.createExperiment(
    reqWith(fakeGithub({ failInvite: true }), { body: { ...common, title: "Quick Sort", institute: "NITK", developers: ["dev-person"] } }),
    res
  );
  assert.equal(res.body.request.status, "partial");
  assert.match(res.body.request.error, /Inviting the developer failed/);
});

test("an unknown developer is refused before anything is created", { skip }, async () => {
  const gh = fakeGithub();
  await assert.rejects(
    repos.createExperiment(reqWith(gh, { body: { ...common, title: "Heap Sort", institute: "IITB", developers: "dev-person, nobody-here" } }), fakeRes()),
    { statusCode: 400, message: /No GitHub user/ }
  );
  assert.equal(gh.log.length, 0);
  const { rows } = await pool.query("select count(*)::int n from repo_requests");
  assert.equal(rows[0].n, 0);
});

test("limits each person to 30 repositories an hour", { skip }, async () => {
  for (let i = 0; i < 30; i += 1) {
    await repos.createExperiment(reqWith(fakeGithub(), { body: { ...common, title: `Sorting ${i}`, institute: "IITK" } }), fakeRes());
  }
  await assert.rejects(
    repos.createExperiment(reqWith(fakeGithub(), { body: { ...common, title: "Sorting 30", institute: "IITK" } }), fakeRes()),
    { statusCode: 429 }
  );
  const limits = fakeRes();
  await repos.getLimits(reqWith(fakeGithub()), limits);
  assert.equal(limits.body.left, 0);
  assert.equal(limits.body.blockedBy, "person");
  assert.ok(limits.body.minutesToWait >= 59 && limits.body.minutesToWait <= 60);
  await assert.rejects(
    repos.createExperiment(reqWith(fakeGithub(), { body: { ...common, title: "Sorting 31", institute: "IITK" } }), fakeRes()),
    { statusCode: 429, message: /limit of 30 repositories per person in an hour\. You can create the next one in about (59|60) minutes/ }
  );
  // Someone else can still create.
  await repos.createExperiment(reqWith(fakeGithub(), { body: { ...common, title: "Sorting 30", institute: "IITK" }, login: "admin-two" }), fakeRes());
});

test("the list check reports free, taken, repeated and invalid rows, and creates nothing", { skip }, async () => {
  const gh = fakeGithub({ existing: ["exp-bubble-sort-iiith"] });
  const res = fakeRes();
  await repos.checkExperimentList(
    reqWith(gh, {
      body: {
        institute: "IIITH",
        labName: "Data Structures Lab",
        topics: "iiith, Phase 4",
        experiments: [
          { title: "Bubble Sort" },
          { title: "Merge Sort" },
          { title: "merge sort!" },
          { title: "x", shortName: "Bad Name" },
          { title: "Quick Sort", shortName: "qsort" },
        ],
      },
    }),
    res
  );
  const rows = res.body.rows;
  assert.deepEqual(rows.map((r) => [r.valid, r.available, r.repoName]), [
    [true, false, "exp-bubble-sort-iiith"],
    [true, true, "exp-merge-sort-iiith"],
    [false, undefined, "exp-merge-sort-iiith"],
    [false, undefined, undefined],
    [true, true, "exp-qsort-iiith"],
  ]);
  assert.match(rows[2].problem, /Same name as row 2/);
  assert.equal(rows[1].description, "This experiment belongs to Data Structures Lab . Full Name: Merge Sort");
  assert.deepEqual(res.body.topics, ["iiith", "phase-4"]);
  assert.equal(gh.log.length, 0);
  const tooMany = Array.from({ length: 21 }, (_, i) => ({ title: `Exp ${i}` }));
  await assert.rejects(
    repos.checkExperimentList(reqWith(gh, { body: { institute: "IIITH", labName: "L", experiments: tooMany } }), fakeRes()),
    { statusCode: 400, message: /at most 20/ }
  );
});

test("lab name and issue link are required, and topics must follow GitHub's rules", { skip }, async () => {
  const gh = fakeGithub();
  const tries = [
    [{ title: "Alpha Test", institute: "IITK", issueUrl: ISSUE }, /lab name/],
    [{ title: "Alpha Test", institute: "IITK", labName: "L" }, /issue/],
    [{ title: "Alpha Test", institute: "IITK", labName: "L", issueUrl: "https://example.com/issues/1" }, /issue link/],
    [{ title: "Alpha Test", institute: "IITK", labName: "L", issueUrl: ISSUE, topics: "ok, ###" }, /not a usable topic/],
  ];
  for (const [body, message] of tries) {
    await assert.rejects(repos.createExperiment(reqWith(gh, { body }), fakeRes()), { statusCode: 400, message });
  }
  assert.equal(gh.log.length, 0);
});

test("Pages is switched on at creation when gh-pages already exists", { skip }, async () => {
  const gh = fakeGithub({ ghPages: ["exp-optics-lab-iitr"] });
  const res = fakeRes();
  await repos.createExperiment(reqWith(gh, { body: { ...common, title: "Optics Lab", institute: "IITR" } }), res);
  assert.ok(gh.log.some((l) => l[0] === "pages" && l[1] === "exp-optics-lab-iitr"));
  assert.equal(res.body.request.pagesUrl, "https://virtual-labs.github.io/exp-optics-lab-iitr/");
  assert.ok(res.body.request.pagesEnabledAt);
});

test("Set up Pages works only for repositories this app created, once gh-pages exists", { skip }, async () => {
  const made = fakeRes();
  await repos.createExperiment(reqWith(fakeGithub(), { body: { ...common, title: "Lens Maker", institute: "IITR" } }), made);
  const id = made.body.request.id;

  // No gh-pages branch yet: refused with a clear message, nothing switched on.
  const early = fakeGithub();
  await assert.rejects(
    repos.setupPages(reqWith(early, { params: { id: String(id) } }), fakeRes()),
    { statusCode: 409, message: /No gh-pages branch yet/ }
  );
  assert.equal(early.log.length, 0);

  // Once it exists, Pages is switched on and saved.
  const later = fakeGithub({ ghPages: ["exp-lens-maker-iitr"] });
  const res = fakeRes();
  await repos.setupPages(reqWith(later, { params: { id: String(id) } }), res);
  assert.deepEqual(later.log, [
    ["pages", "exp-lens-maker-iitr"],
    ["homepage", "exp-lens-maker-iitr", "https://virtual-labs.github.io/exp-lens-maker-iitr/"],
  ]);
  assert.equal(res.body.request.pagesUrl, "https://virtual-labs.github.io/exp-lens-maker-iitr/");

  // A second time does nothing on GitHub.
  const again = fakeGithub({ ghPages: ["exp-lens-maker-iitr"] });
  const res2 = fakeRes();
  await repos.setupPages(reqWith(again, { params: { id: String(id) } }), res2);
  assert.equal(res2.body.already, true);
  assert.equal(again.log.length, 0);

  // Unknown ids and failed requests are refused.
  await assert.rejects(repos.setupPages(reqWith(later, { params: { id: "999999" } }), fakeRes()), { statusCode: 404 });
  await assert.rejects(repos.setupPages(reqWith(later, { params: { id: "abc" } }), fakeRes()), { statusCode: 400 });
  await repos
    .createExperiment(reqWith(fakeGithub({ failGenerate: true }), { body: { ...common, title: "Broken One", institute: "IITR" } }), fakeRes())
    .catch(() => {});
  const { rows } = await pool.query("select id from repo_requests where status = 'failed'");
  await assert.rejects(repos.setupPages(reqWith(later, { params: { id: String(rows[0].id) } }), fakeRes()), { statusCode: 400 });
});

test("nothing secret is ever logged, and settings are reported by name only", { skip }, async () => {
  const lines = [];
  const saved = { log: console.log, error: console.error, warn: console.warn };
  for (const k of Object.keys(saved)) console[k] = (...a) => lines.push(a.map(String).join(" "));
  const savedEnv = { ...process.env };
  process.env.GITHUB_APP_ID = "99";
  process.env.GITHUB_APP_PRIVATE_KEY = SECRET;
  try {
    await repos.createExperiment(reqWith(fakeGithub(), { body: { ...common, title: "Logged One", institute: "IITR" } }), fakeRes());
    await repos.createExperiment(reqWith(fakeGithub({ failGenerate: true }), { body: { ...common, title: "Logged Two", institute: "IITR" } }), fakeRes()).catch(() => {});
    const status = fakeRes();
    await repos.getStatus({ app: { get: () => undefined } }, status);
    assert.ok(!JSON.stringify(status.body).includes(SECRET));
  } finally {
    Object.assign(console, saved);
    process.env = savedEnv;
  }
  assert.ok(lines.length >= 2);
  for (const line of lines) assert.ok(!line.includes(SECRET) && !line.includes("BEGIN"), line);
});

test("without the App settings, creation says what is missing", { skip }, async () => {
  const savedEnv = { ...process.env };
  delete process.env.GITHUB_APP_ID;
  delete process.env.GITHUB_APP_PRIVATE_KEY;
  try {
    await assert.rejects(
      repos.createExperiment(reqWith(undefined, { body: { ...common, title: "No Setup", institute: "IITG" } }), fakeRes()),
      { statusCode: 503, message: /GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY/ }
    );
  } finally {
    process.env = savedEnv;
  }
});

// ---------- the real GitHub calls, with GitHub's answers simulated ----------

const { createRepoOps } = require("../github/repo-ops");

const answer = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("makes exactly the calls repository creation needs, and no others", async () => {
  const calls = [];
  let branchTries = 0;
  const fetch = async (url, options) => {
    const call = `${options.method} ${url.replace("https://api.github.com", "")}`;
    calls.push(call);
    assert.equal(options.headers.authorization, "token inst-token");
    if (call === "GET /repos/virtual-labs/exp-a-iiith") return answer(404, { message: "Not Found" });
    if (call.endsWith("/generate")) return answer(201, { html_url: "https://github.com/virtual-labs/exp-a-iiith", default_branch: "main" });
    if (call === "GET /repos/virtual-labs/exp-a-iiith/branches/main") {
      branchTries += 1;
      return branchTries < 3 ? answer(404, { message: "Branch not found" }) : answer(200, { commit: { sha: "c0ffee" } });
    }
    if (call.endsWith("/git/refs")) {
      const { ref } = JSON.parse(options.body);
      return ref === "refs/heads/testing" ? answer(422, { message: "Reference already exists" }) : answer(201, {});
    }
    if (call === "PUT /repos/virtual-labs/exp-a-iiith/topics") {
      assert.deepEqual(JSON.parse(options.body), { names: ["iitk", "phase-4"] });
      return answer(200, { names: ["iitk", "phase-4"] });
    }
    if (call === "PATCH /repos/virtual-labs/exp-a-iiith") {
      assert.deepEqual(JSON.parse(options.body), { homepage: "https://virtual-labs.github.io/exp-a-iiith/" });
      return answer(200, {});
    }
    if (call === "GET /repos/virtual-labs/exp-a-iiith/branches/gh-pages") return answer(404, { message: "Branch not found" });
    if (call === "POST /repos/virtual-labs/exp-a-iiith/pages") {
      assert.deepEqual(JSON.parse(options.body), { source: { branch: "gh-pages", path: "/" } });
      return answer(409, { message: "GitHub Pages is already enabled." });
    }
    if (call === "GET /repos/virtual-labs/exp-a-iiith/pages") return answer(200, { html_url: "https://virtual-labs.github.io/exp-a-iiith/" });
    if (call === "GET /users/ghost-user") return answer(404, { message: "Not Found" });
    if (call.startsWith("PUT /repos/virtual-labs/exp-a-iiith/collaborators/")) {
      assert.deepEqual(JSON.parse(options.body), { permission: "push" });
      return answer(201, {});
    }
    return answer(500, { message: `unexpected ${call}` });
  };
  const ops = createRepoOps({ owner: "virtual-labs", getToken: async () => "inst-token", sleep: async () => {}, fetch });
  assert.equal(await ops.repoExists("exp-a-iiith"), false);
  const made = await ops.generateFromTemplate({ template: "ph3-exp-template", repo: "exp-a-iiith", description: "d" });
  assert.equal(made.defaultBranch, "main");
  const sha = await ops.waitForBranch("exp-a-iiith", "main");
  assert.equal(sha, "c0ffee");
  assert.equal(await ops.createBranch("exp-a-iiith", "dev", sha), "created");
  assert.equal(await ops.createBranch("exp-a-iiith", "testing", sha), "exists");
  await ops.setTopics("exp-a-iiith", ["iitk", "phase-4"]);
  await ops.setHomepage("exp-a-iiith", "https://virtual-labs.github.io/exp-a-iiith/");
  assert.equal(await ops.branchExists("exp-a-iiith", "gh-pages"), false);
  assert.deepEqual(await ops.enablePages("exp-a-iiith"), { url: "https://virtual-labs.github.io/exp-a-iiith/", already: true });
  assert.equal(await ops.findPerson("ghost-user"), null);
  await ops.inviteDeveloper("exp-a-iiith", "dev-person");
  // Nothing is deleted, and the only setting changed is the website link.
  assert.ok(calls.every((c) => !c.startsWith("DELETE")));
  assert.deepEqual(calls.filter((c) => c.startsWith("PATCH")), ["PATCH /repos/virtual-labs/exp-a-iiith"]);
  assert.deepEqual(calls[1], "POST /repos/virtual-labs/ph3-exp-template/generate");
});

test("a GitHub failure becomes a short message without the token", async () => {
  const fetch = async () => answer(403, { message: "Resource not accessible by integration" });
  const ops = createRepoOps({ owner: "virtual-labs", getToken: async () => "inst-SECRET", fetch });
  await assert.rejects(
    ops.generateFromTemplate({ template: "t", repo: "r", description: "d" }),
    (e) =>
      e.message.startsWith("Creating the repository from the template failed. GitHub answered 403: Resource not accessible by integration") &&
      !JSON.stringify(e).includes("SECRET")
  );
});

test("a refused call is tried once more with a new token", async () => {
  let tokens = 0;
  let resets = 0;
  const seen = [];
  const fetch = async (url, options) => {
    seen.push(options.headers.authorization);
    return seen.length === 1
      ? answer(403, { message: "Resource not accessible by integration" })
      : answer(201, { html_url: "https://virtual-labs.github.io/exp-a-iiith/" });
  };
  const ops = createRepoOps({
    owner: "virtual-labs",
    getToken: async () => `tok-${++tokens}`,
    resetToken: () => {
      resets += 1;
    },
    fetch,
  });
  const pages = await ops.enablePages("exp-a-iiith");
  assert.equal(pages.url, "https://virtual-labs.github.io/exp-a-iiith/");
  assert.equal(resets, 1);
  assert.deepEqual(seen, ["token tok-1", "token tok-2"]);
});

test("if the permission is still missing, the message says what to do", async () => {
  const fetch = async () => answer(403, { message: "Resource not accessible by integration" });
  const ops = createRepoOps({ owner: "virtual-labs", getToken: async () => "t", fetch });
  await assert.rejects(ops.enablePages("exp-a-iiith"), (e) =>
    /^Switching on GitHub Pages failed\. GitHub answered 403: Resource not accessible by integration\. The GitHub App does not have the permission/.test(e.message) &&
    /accept the App's updated permissions/.test(e.message)
  );
});

test("the token cache can be cleared", async () => {
  let n = 0;
  const http = {
    request: async (config) =>
      config.url.endsWith("/installation")
        ? { data: { id: 1 } }
        : { data: { token: `tok-${++n}`, expires_at: new Date(Date.now() + 3600_000).toISOString() } },
  };
  const auth = createAppAuth({ env: { GITHUB_APP_ID: "7", GITHUB_APP_PRIVATE_KEY: pem, GITHUB_OWNER: "virtual-labs" }, http });
  assert.equal(await auth.getToken(), "tok-1");
  assert.equal(await auth.getToken(), "tok-1");
  auth.resetToken();
  assert.equal(await auth.getToken(), "tok-2");
});

test("the wait is worked out from when the oldest counted request was made", () => {
  const { limitStatus } = require("../controllers/repos");
  const now = new Date("2026-12-24T08:00:00Z");
  const ago = (min) => new Date(now.getTime() - min * 60000);
  // 30 of my requests, made 50 to 21 minutes ago.
  const mine = Array.from({ length: 30 }, (_, i) => ago(50 - i));
  const full = limitStatus({ now, mine, everyone: mine });
  assert.equal(full.left, 0);
  assert.equal(full.minutesToWait, 10);
  assert.equal(full.nextAt.toISOString(), "2026-12-24T08:10:00.000Z");
  assert.equal(full.person.allFreeAt.toISOString(), "2026-12-24T08:39:00.000Z");
  // 24 used: 6 left, no wait.
  const some = limitStatus({ now, mine: mine.slice(6), everyone: mine.slice(6) });
  assert.deepEqual([some.left, some.nextAt, some.minutesToWait], [6, null, 0]);
  // Everyone together at 60 while I have 5: the overall limit decides.
  const others = Array.from({ length: 60 }, (_, i) => ago(59 - i * 0.5));
  const busy = limitStatus({ now, mine: mine.slice(25), everyone: others });
  assert.deepEqual([busy.left, busy.blockedBy, busy.minutesToWait], [0, "everyone", 1]);
  // Nothing in the last hour.
  assert.equal(limitStatus({ now, mine: [], everyone: [] }).left, 30);
});
