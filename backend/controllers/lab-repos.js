// Create Repo page, Lab repository: read a forum hosting request, check every
// experiment repository and tag, then create the lab repository from the lab
// template with its lab-descriptor.json. Admins only (routes/repos.js).
const { StatusCodes } = require("http-status-codes");
const { BadRequestError } = require("../errors");
const { parseIssueUrl } = require("../github/repo-names");
const { parseLabIssue, buildLab, suggestBaseUrl, toLabShortName, BROAD_AREAS, PHASES } = require("../github/lab-repo");
const { INSTITUTES } = require("../github/repo-names");
const requests = require("../db/repo-requests");
const { getOps, httpError, logOutcome, limitStatus } = require("./repos");

const LAB_TEMPLATE = () => process.env.LAB_TEMPLATE_REPO || "ph3-lab-template";
const owner = () => process.env.GITHUB_OWNER || "virtual-labs";

// The issue's repository and number, from its link. Only issues in the
// organization can be read.
const issueParts = (issueUrl) => {
  const parsed = parseIssueUrl(issueUrl);
  if (!parsed.ok) throw new BadRequestError(parsed.problem);
  const [, org, repo, number] = parsed.url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)$/);
  if (org.toLowerCase() !== owner().toLowerCase()) {
    throw new BadRequestError(`Only issues in ${owner()} can be read`);
  }
  return { url: parsed.url, repo, number: Number(number) };
};

const getLabOptions = async (req, res) => {
  res.status(StatusCodes.OK).json({
    template: LAB_TEMPLATE(),
    phases: PHASES,
    broadAreas: Object.entries(BROAD_AREAS).map(([code, v]) => ({ code, name: v.name })),
    institutes: Object.entries(INSTITUTES).map(([code, v]) => ({ code, name: v.name, suffix: v.suffix })),
  });
};

// Reads the issue and returns the form's fields, for the person to check.
const readLabIssue = async (req, res) => {
  const issue = issueParts(req.body && req.body.issueUrl);
  const found = await getOps(req).readIssue(issue.repo, issue.number);
  const fields = parseLabIssue(found.body, { owner: owner() });
  const inst = INSTITUTES[fields.institute];
  res.status(StatusCodes.OK).json({
    issue: { url: issue.url, title: found.title, state: found.state },
    fields: {
      ...fields,
      shortName: inst ? toLabShortName(fields.labName, inst.suffix) : "",
      baseUrl: suggestBaseUrl(fields.labName, fields.institute),
    },
  });
};

// Checks the experiments (repository and tag), and that the lab repository
// name and base address are free. Returns one result per experiment.
const runChecks = async (req, built) => {
  const ops = getOps(req);
  const rows = built.descriptor.experiments.map((e, index) => ({ index, repo: e.repo.split("/").pop(), tag: e.tag }));
  for (let i = 0; i < rows.length; i += 5) {
    await Promise.all(
      rows.slice(i, i + 5).map(async (r) => {
        r.repoFound = await ops.repoExists(r.repo);
        r.tagFound = r.repoFound ? await ops.tagExists(r.repo, r.tag) : false;
        r.problem = !r.repoFound
          ? `${r.repo} does not exist in ${owner()}`
          : !r.tagFound
          ? `${r.repo} has no tag ${r.tag}`
          : null;
      })
    );
  }
  const problems = rows.filter((r) => r.problem).map((r) => `Experiment ${r.index + 1}: ${r.problem}`);
  if (await ops.repoExists(built.repoName)) problems.push(`${built.repoName} already exists in ${owner()}`);
  const baseUser = await requests.baseUrlInUse(built.baseUrl);
  if (baseUser) problems.push(`${built.baseUrl} is already used by ${baseUser}`);
  return { rows, problems };
};

const checkLab = async (req, res) => {
  const built = buildLab(req.body || {}, { owner: owner() });
  if (!built.ok) {
    return res.status(StatusCodes.OK).json({ ok: false, problems: built.problems, repoName: built.repoName, baseUrl: built.baseUrl });
  }
  const checks = await runChecks(req, built);
  res.status(StatusCodes.OK).json({
    ok: checks.problems.length === 0,
    problems: checks.problems,
    experiments: checks.rows,
    repoName: built.repoName,
    baseUrl: built.baseUrl,
    description: built.description,
    content: built.content,
  });
};

const createLab = async (req, res) => {
  const body = req.body || {};
  const issue = issueParts(body.issueUrl);
  const built = buildLab(body, { owner: owner() });
  if (!built.ok) throw new BadRequestError(built.problems.join(". "));
  const me = req.appUser.login;
  const ops = getOps(req);

  await requests.closeStaleRequests();
  const limits = limitStatus(await requests.recentRequestTimes(me));
  if (limits.left === 0) {
    throw httpError(
      StatusCodes.TOO_MANY_REQUESTS,
      `The hourly limit for creating repositories has been reached. You can create the next one in about ${limits.minutesToWait} minute${limits.minutesToWait === 1 ? "" : "s"}.`
    );
  }

  // The same checks again, on the server, just before creating: a missing
  // experiment repository or tag blocks creation.
  const checks = await runChecks(req, built);
  if (checks.problems.length) throw httpError(StatusCodes.CONFLICT, `Nothing was created. ${checks.problems.join(". ")}`);

  const template = LAB_TEMPLATE();
  const request = await requests.startRequest({
    kind: "lab",
    repoName: built.repoName,
    title: built.labName,
    institute: built.institute,
    template,
    developers: [],
    requestedBy: me,
    issueUrl: issue.url,
    labName: built.labName,
    topics: [],
    baseUrl: built.baseUrl,
    descriptor: built.descriptor,
  });
  if (!request) {
    throw httpError(StatusCodes.CONFLICT, `${built.repoName} or ${built.baseUrl} is already being created or was created from this app`);
  }
  const finish = async (status, fields) => {
    const done = await requests.finishRequest(request.id, { status, ...fields });
    logOutcome({ id: request.id, kind: "lab", repo: built.repoName, by: me, status, error: fields.error || undefined });
    return done;
  };

  let created;
  try {
    created = await ops.generateFromTemplate({ template, repo: built.repoName, description: built.description });
  } catch (error) {
    await finish("failed", { error: error.message });
    throw httpError(StatusCodes.BAD_GATEWAY, `Nothing was created. ${error.message}`);
  }

  // The repository exists now: a problem writing the descriptor is reported,
  // not undone.
  let problem = null;
  try {
    await ops.waitForBranch(built.repoName, created.defaultBranch);
    await ops.replaceFile(
      built.repoName,
      "lab-descriptor.json",
      built.content,
      `Lab descriptor for ${built.labName}`,
      { branch: created.defaultBranch }
    );
  } catch (error) {
    problem = `${error.message}; lab-descriptor.json still holds the template's content`;
  }
  const saved = await finish(problem ? "partial" : "created", { repoUrl: created.url, error: problem });
  res.status(StatusCodes.CREATED).json({ request: saved });
};

module.exports = { getLabOptions, readLabIssue, checkLab, createLab };
