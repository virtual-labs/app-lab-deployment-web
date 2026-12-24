// The GitHub calls behind repository creation, made with the GitHub App's
// installation token. Kept to what creation needs: there is deliberately no
// call here that changes or deletes an existing repository.
const { Octokit } = require("@octokit/rest");
const { describeGithubError } = require("./app-auth");

class GithubCallError extends Error {
  constructor(step, error) {
    super(`${step} failed. ${describeGithubError(error)}`);
    this.name = "GithubCallError";
    this.status = error && error.status;
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const quiet = { debug() {}, info() {}, warn() {}, error() {} };

// fetch is only passed in by tests.
const createRepoOps = ({ owner, getToken, sleep = wait, fetch }) => {
  const client = async () =>
    new Octokit({ auth: await getToken(), log: quiet, ...(fetch ? { request: { fetch } } : {}) });

  const step = async (name, fn) => {
    try {
      return await fn(await client());
    } catch (error) {
      throw new GithubCallError(name, error);
    }
  };

  // true if a repository with this name exists in the organization.
  const repoExists = async (repo) => {
    try {
      await (await client()).repos.get({ owner, repo });
      return true;
    } catch (error) {
      if (error.status === 404) return false;
      throw new GithubCallError("Checking the name", error);
    }
  };

  const generateFromTemplate = ({ template, repo, description }) =>
    step("Creating the repository from the template", async (octokit) => {
      const { data } = await octokit.repos.createUsingTemplate({
        template_owner: owner,
        template_repo: template,
        owner,
        name: repo,
        description,
        private: false,
        include_all_branches: false,
      });
      return { url: data.html_url, defaultBranch: data.default_branch || "main" };
    });

  // GitHub fills a new repository from the template in the background, so the
  // first branch can take a few seconds to appear.
  const waitForBranch = async (repo, branch, { tries = 15, delayMs = 1000 } = {}) => {
    for (let i = 0; i < tries; i += 1) {
      try {
        const { data } = await (await client()).repos.getBranch({ owner, repo, branch });
        return data.commit.sha;
      } catch (error) {
        if (error.status !== 404 && error.status !== 409) {
          throw new GithubCallError(`Reading the ${branch} branch`, error);
        }
      }
      await sleep(delayMs);
    }
    throw new Error(`The ${branch} branch did not appear in time`);
  };

  // Creates a branch; one that already exists is left as it is.
  const createBranch = (repo, branch, sha) =>
    step(`Creating the ${branch} branch`, async (octokit) => {
      try {
        await octokit.git.createRef({ owner, repo, ref: `refs/heads/${branch}`, sha });
        return "created";
      } catch (error) {
        if (error.status === 422) return "exists";
        throw error;
      }
    });

  // The person's exact login, name and picture, or null if there is none.
  const findPerson = async (login) => {
    try {
      const { data } = await (await client()).users.getByUsername({ username: login });
      if (data.type !== "User") return { notPerson: true, login: data.login, type: data.type };
      return { login: data.login, name: data.name || "", avatarUrl: data.avatar_url || "" };
    } catch (error) {
      if (error.status === 404) return null;
      throw new GithubCallError("Looking up the GitHub user", error);
    }
  };

  // Sets the topics shown in the repository's About section.
  const setTopics = (repo, names) =>
    step("Adding the topics", async (octokit) => {
      await octokit.repos.replaceAllTopics({ owner, repo, names });
    });

  // Invites the developer with write access ("push"). Never admin.
  const inviteDeveloper = (repo, login) =>
    step("Inviting the developer", async (octokit) => {
      await octokit.repos.addCollaborator({ owner, repo, username: login, permission: "push" });
    });

  return { repoExists, generateFromTemplate, waitForBranch, createBranch, setTopics, findPerson, inviteDeveloper };
};

module.exports = { createRepoOps, GithubCallError };
