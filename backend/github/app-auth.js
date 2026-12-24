// Signs in to GitHub as the virtual-labs GitHub App and hands out short-lived
// installation tokens (they expire after one hour).
//
// Settings (Vercel: Production environment only, never in a file in the repo):
//   GITHUB_APP_ID               the App's numeric ID
//   GITHUB_APP_PRIVATE_KEY      the App's private key (the whole .pem text;
//                               "\n" escapes and base64 are accepted too)
//   GITHUB_APP_INSTALLATION_ID  optional: found automatically from GITHUB_OWNER
//
// Nothing secret leaves this file: errors carry only GitHub's status and its
// short message, never request headers, tokens or the key.
const crypto = require("crypto");
const axios = require("axios");

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 15000;
const REFRESH_EARLY_MS = 5 * 60 * 1000;

class GithubAppError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "GithubAppError";
    this.status = status;
  }
}

const settingNames = ["GITHUB_APP_ID", "GITHUB_APP_PRIVATE_KEY", "GITHUB_OWNER"];

// Which settings are missing, by name only (never their values).
const missingSettings = (env = process.env) => settingNames.filter((name) => !env[name]);

const readPrivateKey = (raw) => {
  let text = String(raw || "").trim();
  if (!text) throw new GithubAppError("GITHUB_APP_PRIVATE_KEY is not set");
  if (!text.includes("-----BEGIN")) {
    text = Buffer.from(text, "base64").toString("utf8").trim();
  }
  text = text.replace(/\\n/g, "\n");
  try {
    return crypto.createPrivateKey(text);
  } catch (error) {
    // The key itself is never echoed back.
    throw new GithubAppError("GITHUB_APP_PRIVATE_KEY is not a valid private key");
  }
};

const base64url = (value) =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

// A JSON Web Token that proves we are the App. Valid for 9 minutes.
const createAppJwt = ({ appId, privateKey, now = Date.now() }) => {
  const seconds = Math.floor(now / 1000);
  const header = base64url({ alg: "RS256", typ: "JWT" });
  const payload = base64url({ iat: seconds - 60, exp: seconds + 9 * 60, iss: String(appId) });
  const signature = crypto
    .sign("RSA-SHA256", Buffer.from(`${header}.${payload}`), privateKey)
    .toString("base64url");
  return `${header}.${payload}.${signature}`;
};

// Turns any GitHub or network error into a short message that is safe to log
// and to show: status and GitHub's own message only.
const describeGithubError = (error) => {
  const status = error && (error.status || (error.response && error.response.status));
  const data = error && error.response && error.response.data;
  const githubMessage = data && typeof data.message === "string" ? data.message : "";
  if (status) return `GitHub answered ${status}${githubMessage ? `: ${githubMessage}` : ""}`;
  if (error && error.code) return `Could not reach GitHub (${error.code})`;
  return "Could not reach GitHub";
};

const createAppAuth = ({ env = process.env, http = axios, clock = () => Date.now() } = {}) => {
  let cached = null;
  let installationId = env.GITHUB_APP_INSTALLATION_ID || null;
  let key = null;

  const appJwt = () => {
    if (!env.GITHUB_APP_ID) throw new GithubAppError("GITHUB_APP_ID is not set");
    key = key || readPrivateKey(env.GITHUB_APP_PRIVATE_KEY);
    return createAppJwt({ appId: env.GITHUB_APP_ID, privateKey: key, now: clock() });
  };

  const call = async (method, url, jwt, data) => {
    try {
      const response = await http.request({
        method,
        url: `${GITHUB_API}${url}`,
        data,
        timeout: TIMEOUT_MS,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${jwt}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
      return response.data;
    } catch (error) {
      const status = error.response && error.response.status;
      throw new GithubAppError(`GitHub App sign-in failed. ${describeGithubError(error)}`, status);
    }
  };

  const findInstallation = async (jwt) => {
    if (installationId) return installationId;
    const owner = env.GITHUB_OWNER;
    const data = await call("get", `/orgs/${encodeURIComponent(owner)}/installation`, jwt);
    installationId = data.id;
    return installationId;
  };

  // A token for the App's installation on GITHUB_OWNER, reused until five
  // minutes before it expires.
  const getToken = async () => {
    if (cached && cached.expiresAt - REFRESH_EARLY_MS > clock()) return cached.token;
    const jwt = appJwt();
    const id = await findInstallation(jwt);
    const data = await call("post", `/app/installations/${encodeURIComponent(id)}/access_tokens`, jwt);
    cached = { token: data.token, expiresAt: new Date(data.expires_at).getTime() };
    return cached.token;
  };

  // Forgets the current token, so the next call gets a new one. Used when
  // GitHub refuses a call: a token keeps the permissions the App had when it
  // was made, so one made before a permission was accepted lacks it.
  const resetToken = () => {
    cached = null;
  };

  return { getToken, resetToken };
};

module.exports = {
  createAppAuth,
  createAppJwt,
  readPrivateKey,
  describeGithubError,
  missingSettings,
  GithubAppError,
};
