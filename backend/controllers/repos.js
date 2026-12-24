// Create Repo page: new experiment repositories in the GitHub organization,
// made from the experiment template by the virtual-labs GitHub App.
// Admins only (see routes/repos.js). Every request is recorded in repo_requests.
const { StatusCodes } = require("http-status-codes");
const { BadRequestError, CustomAPIError } = require("../errors");
const { createAppAuth, missingSettings } = require("../github/app-auth");
const { createRepoOps } = require("../github/repo-ops");
const { INSTITUTES, buildExperimentRepo } = require("../github/repo-names");
const { isGithubLogin } = require("../db/users");
const requests = require("../db/repo-requests");

const EXPERIMENT_TEMPLATE = () => process.env.EXPERIMENT_TEMPLATE_REPO || "ph3-exp-template";
const EXTRA_BRANCHES = ["dev", "testing"];
const PER_PERSON_PER_HOUR = 10;
const EVERYONE_PER_HOUR = 30;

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
    defaultOps = createRepoOps({ owner: process.env.GITHUB_OWNER, getToken: auth.getToken });
  }
  return defaultOps;
};

// Logs what happened without any secret: names, status and a short message.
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
    branches: ["main", ...EXTRA_BRANCHES],
    limits: { perPersonPerHour: PER_PERSON_PER_HOUR, everyonePerHour: EVERYONE_PER_HOUR },
  });
};

const getOptions = async (req, res) => {
  const labs = await requests.listLabChoices();
  res.status(StatusCodes.OK).json({
    institutes: Object.entries(INSTITUTES).map(([code, v]) => ({ code, name: v.name, suffix: v.suffix })),
    labs,
  });
};

// Builds and checks the name, and says whether it is free on GitHub.
const checkExperimentName = async (req, res) => {
  const built = buildExperimentRepo({
    title: req.query.title,
    shortName: req.query.shortName,
    institute: req.query.institute,
  });
  if (!built.ok) {
    return res.status(StatusCodes.OK).json({ valid: false, problem: built.problem });
  }
  const exists = await getOps(req).repoExists(built.repoName);
  return res.status(StatusCodes.OK).json({
    valid: true,
    available: !exists,
    repoName: built.repoName,
    description: built.description,
    problem: exists ? `${built.repoName} already exists in ${process.env.GITHUB_OWNER}` : null,
  });
};

const readLogin = (value) => {
  const login = String(value || "").trim().replace(/^@/, "");
  if (!login) return "";
  if (!isGithubLogin(login)) throw new BadRequestError("Enter a GitHub user name, for example octocat");
  return login;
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
  });
  if (!built.ok) throw new BadRequestError(built.problem);

  let lab = null;
  if (body.labId !== undefined && body.labId !== null && body.labId !== "") {
    const labId = Number(body.labId);
    if (!Number.isSafeInteger(labId) || labId <= 0) throw new BadRequestError("Choose a lab from the list");
    lab = await requests.findLabById(labId);
    if (!lab) throw new BadRequestError("That lab is not in the lab list");
  }
  const developer = readLogin(body.developer);
  const me = req.appUser.login;
  const ops = getOps(req);

  await requests.closeStaleRequests();
  const recent = await requests.countRecentRequests(me);
  if (recent.mine >= PER_PERSON_PER_HOUR || recent.everyone >= EVERYONE_PER_HOUR) {
    throw httpError(
      StatusCodes.TOO_MANY_REQUESTS,
      `At most ${PER_PERSON_PER_HOUR} repositories per person and ${EVERYONE_PER_HOUR} in total can be created in an hour. Try again later.`
    );
  }

  let person = null;
  if (developer) {
    person = await ops.findPerson(developer);
    if (!person) throw new BadRequestError(`No GitHub user named ${developer}`);
    if (person.notPerson) throw new BadRequestError(`${person.login} is not a person's GitHub account`);
  }

  const template = EXPERIMENT_TEMPLATE();
  const request = await requests.startRequest({
    kind: "experiment",
    repoName: built.repoName,
    title: built.title,
    institute: built.institute,
    labId: lab ? lab.id : null,
    template,
    developer: person ? person.login : null,
    requestedBy: me,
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

  // 3. The dev and testing branches, then 4. the developer's invite. The
  // repository exists by now, so a problem here is reported, not undone.
  const problems = [];
  try {
    const sha = await ops.waitForBranch(built.repoName, created.defaultBranch);
    for (const branch of EXTRA_BRANCHES) {
      try {
        await ops.createBranch(built.repoName, branch, sha);
      } catch (error) {
        problems.push(error.message);
      }
    }
  } catch (error) {
    problems.push(`${error.message}; the dev and testing branches were not created`);
  }
  if (person) {
    try {
      await ops.inviteDeveloper(built.repoName, person.login);
    } catch (error) {
      problems.push(error.message);
    }
  }

  const saved = await finish(problems.length ? "partial" : "created", {
    repoUrl: created.url,
    error: problems.length ? problems.join(" | ") : null,
  });
  res.status(StatusCodes.CREATED).json({ request: saved });
};

module.exports = {
  getStatus,
  getOptions,
  checkExperimentName,
  checkDeveloper,
  listRequests,
  createExperiment,
  PER_PERSON_PER_HOUR,
  EVERYONE_PER_HOUR,
};
