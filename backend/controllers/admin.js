const { Octokit } = require("@octokit/rest");
const { StatusCodes } = require("http-status-codes");
const { BadRequestError, NotFoundError } = require("../errors");
const users = require("../db/users");

const readRole = (role) => {
  if (!users.ROLES.includes(role)) {
    throw new BadRequestError("Role must be admin, deployer or viewer");
  }
  return role;
};

// Confirms the GitHub account exists and returns its exact login, name and picture.
const lookupGithubAccount = async (login, token) => {
  const octokit = new Octokit({ auth: token });
  try {
    const { data } = await octokit.users.getByUsername({ username: login });
    if (data.type !== "User") {
      throw new BadRequestError(`${data.login} is a GitHub ${data.type.toLowerCase()}, not a person`);
    }
    return { login: data.login, name: data.name || "", avatarUrl: data.avatar_url || "" };
  } catch (error) {
    if (error.status === 404) {
      throw new BadRequestError(`No GitHub user named ${login}`);
    }
    throw error;
  }
};

const runChange = async (fn) => {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof users.UserChangeError) throw new BadRequestError(error.message);
    throw error;
  }
};

const listUsers = async (req, res) => {
  const rows = await users.listUsers();
  res.status(StatusCodes.OK).json({ users: rows.map(users.toUser) });
};

const addUser = async (req, res) => {
  const login = String(req.body.login || "").trim().replace(/^@/, "");
  if (!users.isGithubLogin(login)) {
    throw new BadRequestError("Enter a GitHub user name, for example octocat");
  }
  const role = readRole(req.body.role);
  if (await users.findUser(login)) {
    throw new BadRequestError(`${login} is already a user. Change their role in the list instead.`);
  }
  const account = await (req.app.get("lookupGithubAccount") || lookupGithubAccount)(
    login,
    req.githubToken
  );
  const row = await users.addUser({ ...account, role, addedBy: req.appUser.login });
  if (!row) {
    throw new BadRequestError(`${account.login} is already a user.`);
  }
  res.status(StatusCodes.CREATED).json({ user: users.toUser(row) });
};

const updateUser = async (req, res) => {
  const changes = {};
  if (req.body.role !== undefined) changes.role = readRole(req.body.role);
  if (req.body.active !== undefined) {
    if (typeof req.body.active !== "boolean") {
      throw new BadRequestError("active must be true or false");
    }
    changes.active = req.body.active;
  }
  if (!Object.keys(changes).length) {
    throw new BadRequestError("Nothing to change");
  }
  const row = await runChange(() =>
    users.updateUser(req.params.login, changes, req.appUser.login)
  );
  if (!row) throw new NotFoundError(`No user named ${req.params.login}`);
  res.status(StatusCodes.OK).json({ user: users.toUser(row) });
};

const removeUser = async (req, res) => {
  if (req.params.login.toLowerCase() === req.appUser.login.toLowerCase()) {
    throw new BadRequestError("You cannot remove yourself. Ask another admin.");
  }
  const row = await runChange(() => users.removeUser(req.params.login));
  if (!row) throw new NotFoundError(`No user named ${req.params.login}`);
  res.status(StatusCodes.OK).json({ removed: row.github_login });
};

module.exports = { listUsers, addUser, updateUser, removeUser, lookupGithubAccount };
