const crypto = require("crypto");
const { Octokit } = require("@octokit/rest");
const { UnauthenticatedError, ForbiddenError } = require("../errors");

// How long a checked GitHub token is trusted before GitHub is asked again.
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

// Comma-separated list, for example "alice,bob". Empty means any GitHub user.
const parseList = (value) =>
  (value || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

// The token can arrive as an "Authorization: Bearer" header (preferred) or,
// for older frontend calls, as an access_token query or body field.
const readToken = (req) => {
  const header = (req.get && req.get("authorization")) || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (match) return match[1].trim();

  const fromQuery = req.query && req.query.access_token;
  if (typeof fromQuery === "string" && fromQuery) return fromQuery;

  const fromBody = req.body && req.body.access_token;
  if (typeof fromBody === "string" && fromBody) return fromBody;

  return null;
};

const lookupGithubUser = async (token) => {
  const octokit = new Octokit({ auth: token });
  const { data } = await octokit.users.getAuthenticated();
  return { login: data.login, id: data.id };
};

const createAuthenticate = ({
  lookupUser = lookupGithubUser,
  allowedUsers = () => parseList(process.env.ALLOWED_GITHUB_USERS),
  now = Date.now,
} = {}) => {
  const cache = new Map();

  return async (req, res, next) => {
    const token = readToken(req);
    if (!token || token === "undefined" || token === "null") {
      throw new UnauthenticatedError("Sign in with GitHub to use this app");
    }

    // Cache by a hash of the token so the token itself is never kept as a key.
    const key = crypto.createHash("sha256").update(token).digest("hex");
    let entry = cache.get(key);

    if (!entry || entry.expires <= now()) {
      let user;
      try {
        user = await lookupUser(token);
      } catch (error) {
        cache.delete(key);
        if (error && (error.status === 401 || error.status === 403)) {
          throw new UnauthenticatedError(
            "GitHub sign-in is not valid or has expired"
          );
        }
        throw new Error("Could not check the GitHub sign-in, try again");
      }
      if (cache.size >= CACHE_MAX_ENTRIES) cache.clear();
      entry = { user, expires: now() + CACHE_TTL_MS };
      cache.set(key, entry);
    }

    const allowed = allowedUsers();
    if (allowed.length && !allowed.includes(entry.user.login.toLowerCase())) {
      throw new ForbiddenError(
        `GitHub user ${entry.user.login} is not allowed to use this app`
      );
    }

    req.githubUser = entry.user;
    req.githubToken = token;

    // Existing controllers read access_token from the query or body.
    if (req.query && !req.query.access_token) req.query.access_token = token;
    if (req.body && typeof req.body === "object" && !req.body.access_token) {
      req.body.access_token = token;
    }

    next();
  };
};

module.exports = {
  authenticate: createAuthenticate(),
  createAuthenticate,
  readToken,
  parseList,
};
