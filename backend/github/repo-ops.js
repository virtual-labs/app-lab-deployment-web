// The GitHub calls behind repository creation, made with the GitHub App's
// installation token. Kept to what creation needs: nothing here deletes a
// repository, switches Pages off or sets a custom domain, and the only
// settings changed (website link, Pages) are changed on repositories the app
// created (see controllers/repos.js).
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
// GitHub's answer when the token lacks a permission.
const notAllowed = (error) => error && error.status === 403 && /not accessible by integration/i.test(String(error.message));

const createRepoOps = ({ owner, getToken, resetToken = () => {}, sleep = wait, fetch }) => {
  const client = async () =>
    new Octokit({ auth: await getToken(), log: quiet, ...(fetch ? { request: { fetch } } : {}) });

  // On "not accessible by integration", try once more with a new token:
  // the old one may predate a permission the org owner has since accepted.
  const step = async (name, fn) => {
    try {
      return await fn(await client());
    } catch (error) {
      if (!notAllowed(error)) throw new GithubCallError(name, error);
      resetToken();
      try {
        return await fn(await client());
      } catch (again) {
        const wrapped = new GithubCallError(name, again);
        if (notAllowed(again)) {
          wrapped.message += ". The GitHub App does not have the permission this needs: an org owner must accept the App's updated permissions (organization Settings > GitHub Apps > Configure).";
        }
        throw wrapped;
      }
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

  // true if the branch exists.
  const branchExists = async (repo, branch) => {
    try {
      await (await client()).repos.getBranch({ owner, repo, branch });
      return true;
    } catch (error) {
      if (error.status === 404) return false;
      throw new GithubCallError(`Looking for the ${branch} branch`, error);
    }
  };

  // The Website field in the repository's About section. Only used on a
  // repository the app has just created, or one it created earlier.
  const setHomepage = (repo, url) =>
    step("Setting the website link", async (octokit) => {
      await octokit.repos.update({ owner, repo, homepage: url });
    });

  // Switches GitHub Pages on, published from the gh-pages branch. If Pages
  // is already on, it is left exactly as it is. Returns the site address.
  const enablePages = (repo) =>
    step("Switching on GitHub Pages", async (octokit) => {
      try {
        const { data } = await octokit.repos.createPagesSite({ owner, repo, source: { branch: "gh-pages", path: "/" } });
        return { url: data.html_url, already: false };
      } catch (error) {
        if (error.status !== 409) throw error;
        const { data } = await octokit.repos.getPages({ owner, repo });
        return { url: data.html_url, already: true };
      }
    });

  // A forum issue (needs the App's Issues: Read-only permission).
  const readIssue = (repo, number) =>
    step("Reading the issue", async (octokit) => {
      const { data } = await octokit.issues.get({ owner, repo, issue_number: number });
      return { title: data.title || "", body: data.body || "", url: data.html_url, state: data.state };
    });

  // true if the repository has this tag.
  const tagExists = async (repo, tag) => {
    try {
      await (await client()).request("GET /repos/{owner}/{repo}/git/ref/tags/{tag}", { owner, repo, tag });
      return true;
    } catch (error) {
      if (error.status === 404) return false;
      throw new GithubCallError(`Checking ${repo} for ${tag}`, error);
    }
  };

  // Replaces one file on a branch in one commit. Used only on a repository the
  // app has just created (the lab's lab-descriptor.json). The template's copy
  // can take a few seconds to appear in a new repository.
  const replaceFile = async (repo, path, content, message, { branch = "main", tries = 15, delayMs = 1000 } = {}) => {
    let sha;
    for (let i = 0; i < tries && !sha; i += 1) {
      try {
        const { data } = await (await client()).repos.getContent({ owner, repo, path, ref: branch });
        sha = data.sha;
      } catch (error) {
        if (error.status !== 404) throw new GithubCallError(`Reading ${path}`, error);
        await sleep(delayMs);
      }
    }
    return step(`Writing ${path}`, async (octokit) => {
      const { data } = await octokit.repos.createOrUpdateFileContents({
        owner,
        repo,
        path,
        message,
        content: Buffer.from(content, "utf8").toString("base64"),
        branch,
        ...(sha ? { sha } : {}),
      });
      return { commit: data.commit && data.commit.sha };
    });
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

  return {
    repoExists,
    generateFromTemplate,
    waitForBranch,
    createBranch,
    branchExists,
    setHomepage,
    enablePages,
    setTopics,
    findPerson,
    inviteDeveloper,
    readIssue,
    tagExists,
    replaceFile,
  };
};

module.exports = { createRepoOps, GithubCallError };
