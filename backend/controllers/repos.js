// Create Repo page: new experiment repositories in the GitHub organization,
// made from the experiment template by the virtual-labs GitHub App.
// Admins only (see routes/repos.js). Every request is recorded in repo_requests.
const { StatusCodes } = require("http-status-codes");
const { BadRequestError, CustomAPIError } = require("../errors");
const { createAppAuth, missingSettings } = require("../github/app-auth");
const { createRepoOps } = require("../github/repo-ops");
const { INSTITUTES, buildExperimentRepo, parseTopics, parseIssueUrl, MAX_LIST } = require("../github/repo-names");
const { isGithubLogin } = require("../db/users");
const requests = require("../db/repo-requests");

const EXPERIMENT_TEMPLATE = () => process.env.EXPERIMENT_TEMPLATE_REPO || "ph3-exp-template";
// Made in this order: testing from main, then dev from testing.
const EXTRA_BRANCHES = ["testing", "dev"];
// The standard GitHub Pages address of a repository in the organization.
const pagesAddress = (repo) => `https://${String(process.env.GITHUB_OWNER || "").toLowerCase()}.github.io/${repo}/`;

const PER_PERSON_PER_HOUR = 30;
const EVERYONE_PER_HOUR = 60;
const MAX_DEVELOPERS = 5;

const httpError = (statusCode, message) => {
  const error = new CustomAPIError(message);
  error.statusCode = statusCode;
  return error;
};

let defaultOps = null;

// The GitHub calls, from the App's settings. Tests put their own in
// app.set("repoOps", ...).
const getOps = (req) => {
  const injected = req.app && req.app.get && req.app.get("repoOps");
  if (injected) return injected;
  const missing = missingSettings();
  if (missing.length) {
    throw httpError(
      StatusCodes.SERVICE_UNAVAILABLE,
      `Repository creation is not set up yet. Missing settings: ${missing.join(", ")}.`
    );
  }
  if (!defaultOps) {
    const auth = createAppAuth();
    defaultOps = createRepoOps({ owner: process.env.GITHUB_OWNER, getToken: auth.getToken, resetToken: auth.resetToken });
  }
  return defaultOps;
};

// Logs what happened without any secret: names, status and a short message.
// How many more repositories can be created now, and when the next ones
// can. The limits are over a rolling hour: each request frees its place
// exactly one hour after it was made (failed requests count too).
const HOUR_MS = 60 * 60 * 1000;
const limitStatus = ({ now, mine, everyone }) => {
  const at = (list, limit) => {
    const used = list.length;
    const left = Math.max(0, limit - used);
    // With the limit reached, the next place frees when the request that
    // took the oldest counted place turns an hour old.
    const nextAt = left > 0 ? null : new Date(new Date(list[used - limit]).getTime() + HOUR_MS);
    const allFreeAt = used ? new Date(new Date(list[used - 1]).getTime() + HOUR_MS) : null;
    return { used, limit, left, nextAt, allFreeAt };
  };
  const person = at(mine, PER_PERSON_PER_HOUR);
  const all = at(everyone, EVERYONE_PER_HOUR);
  const left = Math.min(person.left, all.left);
  const waits = [person.nextAt, all.nextAt].filter(Boolean);
  const nextAt = left > 0 ? null : new Date(Math.max(...waits.map((d) => d.getTime())));
  const blockedBy = left > 0 ? null : person.left === 0 ? "person" : "everyone";
  return {
    now: new Date(now),
    left,
    nextAt,
    blockedBy,
    person,
    everyone: all,
    minutesToWait: nextAt ? Math.max(1, Math.ceil((nextAt.getTime() - new Date(now).getTime()) / 60000)) : 0,
  };
};

const getLimits = async (req, res) => {
  res.status(StatusCodes.OK).json(limitStatus(await requests.recentRequestTimes(req.appUser.login)));
};

const logOutcome = (fields) => {
  console.log(`[repo-create] ${JSON.stringify(fields)}`);
};

const getStatus = async (req, res) => {
  const injected = req.app && req.app.get && req.app.get("repoOps");
  const missing = injected ? [] : missingSettings();
  res.status(StatusCodes.OK).json({
    configured: missing.length === 0,
    missing,
    owner: process.env.GITHUB_OWNER || null,
    experimentTemplate: EXPERIMENT_TEMPLATE(),
    labTemplate: process.env.LAB_TEMPLATE_REPO || "ph3-lab-template",
    branches: ["main", ...EXTRA_BRANCHES],
    limits: { perPersonPerHour: PER_PERSON_PER_HOUR, everyonePerHour: EVERYONE_PER_HOUR, perList: MAX_LIST },
  });
};

const getOptions = async (req, res) => {
  res.status(StatusCodes.OK).json({
    institutes: Object.entries(INSTITUTES).map(([code, v]) => ({ code, name: v.name, suffix: v.suffix })),
  });
};

// Checks a whole list before anything is created: each row's name and
// description, repeats within the list, and whether the name is free on
// GitHub. Nothing is created here.
const checkExperimentList = async (req, res) => {
  const body = req.body || {};
  const rows = Array.isArray(body.experiments) ? body.experiments : [];
  if (rows.length === 0) throw new BadRequestError("Enter at least one experiment");
  if (rows.length > MAX_LIST) throw new BadRequestError(`One list can have at most ${MAX_LIST} experiments`);
  const topics = parseTopics(body.topics);
  const ops = getOps(req);
  const seen = new Map();
  const results = [];
  for (const [index, row] of rows.entries()) {
    const built = buildExperimentRepo({
      title: row && row.title,
      shortName: row && row.shortName,
      institute: body.institute,
      labName: body.labName,
    });
    if (!built.ok) {
      results.push({ index, valid: false, problem: built.problem });
      continue;
    }
    const key = built.repoName.toLowerCase();
    if (seen.has(key)) {
      results.push({
        index,
        valid: false,
        repoName: built.repoName,
        problem: `Same name as row ${seen.get(key) + 1}: change one of the short names`,
      });
      continue;
    }
    seen.set(key, index);
    results.push({ index, valid: true, repoName: built.repoName, shortName: built.shortName, description: built.description });
  }
  // Ask GitHub about the valid names, a few at a time.
  const toCheck = results.filter((r) => r.valid);
  for (let i = 0; i < toCheck.length; i += 5) {
    await Promise.all(
      toCheck.slice(i, i + 5).map(async (r) => {
        const exists = await ops.repoExists(r.repoName);
        r.available = !exists;
        if (exists) r.problem = `${r.repoName} already exists in ${process.env.GITHUB_OWNER}`;
      })
    );
  }
  res.status(StatusCodes.OK).json({ rows: results, topics: topics.ok ? topics.topics : null, topicsProblem: topics.ok ? null : topics.problem });
};

const readLogin = (value) => {
  const login = String(value || "").trim().replace(/^@/, "");
  if (!login) return "";
  if (!isGithubLogin(login)) throw new BadRequestError("Enter a GitHub user name, for example octocat");
  return login;
};

// Primary and secondary handles: a list, or text with commas.
const readDevelopers = (value) => {
  const parts = Array.isArray(value) ? value : String(value || "").split(",");
  const logins = [];
  for (const part of parts.slice(0, 50)) {
    const login = readLogin(part);
    if (login && !logins.some((l) => l.toLowerCase() === login.toLowerCase())) logins.push(login);
  }
  if (logins.length > MAX_DEVELOPERS) throw new BadRequestError(`At most ${MAX_DEVELOPERS} developers can be invited`);
  return logins;
};

// Confirms the developer's GitHub account before they are invited.
const checkDeveloper = async (req, res) => {
  const login = readLogin(req.params.login);
  const person = login ? await getOps(req).findPerson(login) : null;
  if (!person) throw httpError(StatusCodes.NOT_FOUND, `No GitHub user named ${login}`);
  if (person.notPerson) throw new BadRequestError(`${person.login} is a GitHub ${String(person.type).toLowerCase()}, not a person`);
  res.status(StatusCodes.OK).json({ person });
};

const listRequests = async (req, res) => {
  res.status(StatusCodes.OK).json({ requests: await requests.listRequests() });
};

const createExperiment = async (req, res) => {
  const body = req.body || {};
  const built = buildExperimentRepo({
    title: body.title,
    shortName: body.shortName,
    institute: body.institute,
    labName: body.labName,
  });
  if (!built.ok) throw new BadRequestError(built.problem);
  const issue = parseIssueUrl(body.issueUrl);
  if (!issue.ok) throw new BadRequestError(issue.problem);
  const topics = parseTopics(body.topics);
  if (!topics.ok) throw new BadRequestError(topics.problem);
  const developers = readDevelopers(body.developers);
  const me = req.appUser.login;
  const ops = getOps(req);

  await requests.closeStaleRequests();
  const limits = limitStatus(await requests.recentRequestTimes(me));
  if (limits.left === 0) {
    const which =
      limits.blockedBy === "person"
        ? `You have reached the limit of ${PER_PERSON_PER_HOUR} repositories per person in an hour`
        : `The limit of ${EVERYONE_PER_HOUR} repositories in an hour for everyone together has been reached`;
    const minutes = limits.minutesToWait;
    throw httpError(
      StatusCodes.TOO_MANY_REQUESTS,
      `${which}. You can create the next one in about ${minutes} minute${minutes === 1 ? "" : "s"}.`
    );
  }

  const people = [];
  for (const login of developers) {
    const person = await ops.findPerson(login);
    if (!person) throw new BadRequestError(`No GitHub user named ${login}`);
    if (person.notPerson) throw new BadRequestError(`${person.login} is not a person's GitHub account`);
    people.push(person);
  }

  const template = EXPERIMENT_TEMPLATE();
  const request = await requests.startRequest({
    kind: "experiment",
    repoName: built.repoName,
    title: built.title,
    institute: built.institute,
    template,
    developers: people.map((p) => p.login),
    requestedBy: me,
    issueUrl: issue.url,
    labName: built.labName,
    topics: topics.topics,
  });
  if (!request) {
    throw httpError(StatusCodes.CONFLICT, `${built.repoName} is already being created or was created from this app`);
  }

  const finish = async (status, fields) => {
    const done = await requests.finishRequest(request.id, { status, ...fields });
    logOutcome({ id: request.id, repo: built.repoName, by: me, status, error: fields.error || undefined });
    return done;
  };

  // 1. The name must be free on GitHub too.
  let created;
  try {
    if (await ops.repoExists(built.repoName)) {
      await finish("failed", { error: "A repository with this name already exists" });
      throw httpError(StatusCodes.CONFLICT, `${built.repoName} already exists in ${process.env.GITHUB_OWNER}`);
    }
    // 2. Create it from the template.
    created = await ops.generateFromTemplate({ template, repo: built.repoName, description: built.description });
  } catch (error) {
    if (error.statusCode) throw error;
    await finish("failed", { error: error.message });
    throw httpError(StatusCodes.BAD_GATEWAY, `Nothing was created. ${error.message}`);
  }

  // 3. The dev and testing branches, 4. the topics, then 5. the developers'
  // invites. The repository exists by now, so a problem here is reported,
  // not undone.
  const problems = [];
  try {
    // testing from main, then dev from testing.
    const mainSha = await ops.waitForBranch(built.repoName, created.defaultBranch);
    let testingSha = null;
    try {
      await ops.createBranch(built.repoName, "testing", mainSha);
      testingSha = await ops.waitForBranch(built.repoName, "testing");
    } catch (error) {
      problems.push(`${error.message}; the dev branch was not created either, because it is made from testing`);
    }
    if (testingSha) {
      try {
        await ops.createBranch(built.repoName, "dev", testingSha);
      } catch (error) {
        problems.push(error.message);
      }
    }
  } catch (error) {
    problems.push(`${error.message}; the testing and dev branches were not created`);
  }
  // The website link, then Pages if the gh-pages branch is already there
  // (usually it is not yet: the deployment workflow makes it).
  let pagesUrl = null;
  try {
    await ops.setHomepage(built.repoName, pagesAddress(built.repoName));
  } catch (error) {
    problems.push(error.message);
  }
  try {
    if (await ops.branchExists(built.repoName, "gh-pages")) {
      pagesUrl = (await ops.enablePages(built.repoName)).url;
    }
  } catch (error) {
    problems.push(error.message);
  }
  if (topics.topics.length) {
    try {
      await ops.setTopics(built.repoName, topics.topics);
    } catch (error) {
      problems.push(error.message);
    }
  }
  for (const person of people) {
    try {
      await ops.inviteDeveloper(built.repoName, person.login);
    } catch (error) {
      problems.push(`${error.message} (${person.login})`);
    }
  }

  let saved = await finish(problems.length ? "partial" : "created", {
    repoUrl: created.url,
    error: problems.length ? problems.join(" | ") : null,
  });
  if (pagesUrl) saved = await requests.savePages(request.id, pagesUrl);
  res.status(StatusCodes.CREATED).json({ request: saved });
};

// Switches on GitHub Pages (from gh-pages) for a repository this app
// created, and puts the site address in its Website field. Only works on
// repositories in the app's own history.
const setupPages = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new BadRequestError("Unknown request");
  const request = await requests.findRequest(id);
  if (!request) throw httpError(StatusCodes.NOT_FOUND, "That repository is not in this app's history");
  if (!["created", "partial"].includes(request.status) || !request.repoUrl) {
    throw new BadRequestError(`${request.repoName} was not created, so Pages cannot be set up`);
  }
  if (request.kind !== "experiment") {
    throw new BadRequestError("Pages is only set up for experiment repositories");
  }
  if (request.pagesEnabledAt) {
    return res.status(StatusCodes.OK).json({ request, already: true });
  }
  const ops = getOps(req);
  const repo = request.repoName;
  if (!(await ops.branchExists(repo, "gh-pages"))) {
    throw httpError(
      StatusCodes.CONFLICT,
      "No gh-pages branch yet. The deployment workflow creates it on its first run; try again after that."
    );
  }
  let pages;
  try {
    pages = await ops.enablePages(repo);
  } catch (error) {
    logOutcome({ id, repo, by: req.appUser.login, pages: "failed", error: error.message });
    throw httpError(StatusCodes.BAD_GATEWAY, error.message);
  }
  const url = pages.url || pagesAddress(repo);
  // Always (re)set the website link: repositories created before the app
  // set it at creation get it here.
  let warning = null;
  try {
    await ops.setHomepage(repo, url);
  } catch (error) {
    warning = `Pages is on, but the website link was not set. ${error.message}`;
  }
  const saved = await requests.savePages(id, url);
  logOutcome({ id, repo, by: req.appUser.login, pages: pages.already ? "already on" : "switched on" });
  res.status(StatusCodes.OK).json({ request: saved, already: pages.already, warning });
};

module.exports = {
  getStatus,
  getOptions,
  checkExperimentList,
  checkDeveloper,
  listRequests,
  createExperiment,
  setupPages,
  getLimits,
  limitStatus,
  getOps,
  httpError,
  logOutcome,
  PER_PERSON_PER_HOUR,
  EVERYONE_PER_HOUR,
};
