const { StatusCodes } = require("http-status-codes");
const { BadRequestError, NotFoundError } = require("../errors");
const { Octokit } = require("@octokit/rest");
const { Base64 } = require("js-base64");
const axios = require("axios");
const {
  searchLabs,
  upsertLab,
  recordHosting,
  listHostedLabs,
  toSearchResult,
  listDashboardLabs,
  setReportedDate,
} = require("../db/labs");

const githubRepoUrl = (repoName) =>
  `https://github.com/${process.env.GITHUB_OWNER}/${repoName}`;

const repoNameFromUrl = (url) =>
  (url || "")
    .trim()
    .replace(/\.git$/, "")
    .replace(/\/+$/, "")
    .split("/")
    .pop();

// "MM/DD/YYYY" from the hosting form, or "YYYY-MM-DD", to "YYYY-MM-DD".
const toIsoDate = (text) => {
  if (!text) return null;
  const value = String(text).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const [, month, day, year] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
};

const getLabs = async (req, res) => {
  let { search } = req.query;

  if (!search) {
    return res.status(StatusCodes.OK).json({ labs: [], len: 0 });
  }

  search = search.trim();
  const labs = (await searchLabs(search)).map(toSearchResult);

  return res.status(StatusCodes.OK).json({ labs, len: labs.length });
};

const getDescriptor = async (
  access_token,
  reponame,
  want_descriptor_url = false
) => {
  const octokit = new Octokit({
    auth: access_token,
  });
  const owner = process.env.GITHUB_OWNER;
  const repo = reponame;
  const branch = await getDefaultGithubBranch(repo, owner, access_token);
  const file = "lab-descriptor.json";
  const resp = await octokit.request(
    `GET /repos/${owner}/${repo}/contents/${file}?ref=${branch}`,
    {
      owner,
      repo,
      path: file,
      ref: branch,
      headers: {
        "X-GitHub-Api-Version": "2022-11-28",
      },
    }
  );

  const asciiString = atob(resp.data.content);
  let descriptorJson = JSON.parse(asciiString);

  if (want_descriptor_url) {
    descriptorJson.descriptorURL = resp.data.html_url;
  }
  return descriptorJson;
};

const getLabDescriptor = async (req, res) => {
  const { reponame, access_token, want_descriptor_url } = req.query;

  if (!reponame) {
    throw new BadRequestError(`repository name missing`);
  }

  if (!access_token) {
    throw new BadRequestError(`github access_token missing`);
  }
  const descriptorJson = await getDescriptor(
    access_token,
    reponame,
    want_descriptor_url
  );
  return res.status(StatusCodes.OK).json(descriptorJson);
};

const getBlobSHA = async (owner, repo, path, branch, access_token) => {
  const octokit = new Octokit({ auth: access_token });
  const response = await octokit.repos.getContent({
    owner,
    repo,
    path,
    ref: branch,
  });
  const blobSHA = response.data.sha;
  return blobSHA;
};

const commitDescriptor = async (req, res) => {
  const { repoName, descriptor, access_token } = req.body;

  if (!repoName) {
    throw new BadRequestError(`repository name missing`);
  }

  if (!descriptor) {
    throw new BadRequestError(`descriptor missing`);
  }

  const octokit = new Octokit({
    auth: access_token,
  });

  const content = JSON.stringify(descriptor, null, 2);
  const contentEncoded = Base64.encode(content);
  const branch = await getDefaultGithubBranch(
    repoName,
    process.env.GITHUB_OWNER,
    access_token
  );
  const sha = await getBlobSHA(
    process.env.GITHUB_OWNER,
    repoName,
    "lab-descriptor.json",
    branch,
    access_token
  );

  console.log("Got SHA");

  await octokit.repos.createOrUpdateFileContents({
    owner: process.env.GITHUB_OWNER,
    repo: repoName,
    path: "lab-descriptor.json",
    message: "Updated lab-descriptor.json programatically",
    content: contentEncoded,
    branch: branch,
    committer: {
      name: `Lab Deployment Bot`,
      email: "vlabs-lab-deployment@gmail.com",
    },
    sha,
    author: {
      name: "Lab Deployment Bot",
      email: "vlabs-lab-deployment@gmail.com",
    },
  });
  return res.status(StatusCodes.OK).json({ message: "success" });
};

const addLab = async (req, res) => {
  const { university, labName, labLink, discipline, labURL, descriptorURL } =
    req.body;
  {
    if (!university) {
      throw new BadRequestError(`institute name missing`);
    }

    if (!labName) {
      throw new BadRequestError(`lab name missing`);
    }
    if (!labLink) {
      throw new BadRequestError(`lab link missing`);
    }

    if (!discipline) {
      throw new BadRequestError(`discipline name missing`);
    }
    if (!labURL) {
      throw new BadRequestError(`lab url missing`);
    }

    if (!descriptorURL) {
      throw new BadRequestError(`descriptor url missing`);
    }
  }

  const repoName = repoNameFromUrl(labURL);
  if (!repoName) {
    throw new BadRequestError(`lab url is not a repository link`);
  }

  const lab = await upsertLab({
    repoName,
    repoUrl: labURL.trim().replace(/\/+$/, ""),
    institute: university,
    labName,
    labUrl: labLink,
    discipline,
    descriptorUrl: descriptorURL,
  });

  return res.status(StatusCodes.OK).json({
    message: lab.inserted ? "Lab added successfully" : "Lab updated successfully",
  });
};

async function getLatestWorkflowRunId(repoOwner, repoName, workflowId, token) {
  try {
    const response = await axios.get(
      `https://api.github.com/repos/${repoOwner}/${repoName}/actions/workflows/${workflowId}/runs`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github.v3+json",
        },
      }
    );
    return response.data.workflow_runs[0].id;
  } catch (error) {
    console.error("Error getting latest workflow run ID:", error.message);
    throw error;
  }
}

const deployLab = async (req, res) => {
  const { access_token, repoName, workflowName } = req.body;
  console.log("Deploying lab:", repoName, workflowName);

  const repoOwner = process.env.GITHUB_OWNER;
  const branch = await getDefaultGithubBranch(
    repoName,
    repoOwner,
    access_token
  );

  const token = access_token;
  console.log(
    `Deploying ${repoOwner}/${repoName} with "${workflowName}" on ${branch}`
  );

  const apiUrl = `https://api.github.com/repos/${repoOwner}/${repoName}/actions/workflows`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
  };

  try {
    const response = await axios.get(apiUrl, { headers });
    const workflow = response.data.workflows.find(
      (w) => w.name === workflowName
    );
    const workflowId = workflow.id;

    const dispatchResponse = await axios.post(
      `${apiUrl}/${workflowId}/dispatches`,
      {
        ref: branch,
      },
      { headers }
    );

    setTimeout(async () => {
      const workflowRunId = await getLatestWorkflowRunId(
        repoOwner,
        repoName,
        workflowId,
        token
      );
      console.log(
        `Workflow "${workflowName}" triggered successfully for branch "${branch}". Workflow Run ID: ${workflowRunId}`
      );
      return res
        .status(StatusCodes.OK)
        .json({ message: "success", workflowRunId });
    }, 2000);
  } catch (error) {
    console.error("Error triggering workflow:", error.message);
    return res.status(400).json({ message: error.message });
  }
};

async function checkWorkflowStatus(repoOwner, repoName, workflowRunId, token) {
  try {
    const apiURL = `https://api.github.com/repos/${
      repoOwner || process.env.GITHUB_OWNER
    }/${repoName}/actions/runs/${workflowRunId}`;
    console.log("Checking workflow status:", apiURL);
    const workflowRunResponse = await axios.get(apiURL, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
      },
    });

    const status = workflowRunResponse.data.status;
    const conclusion = workflowRunResponse.data.conclusion;
    console.log(
      `Workflow Run ID ${workflowRunId} Status: ${status} Conclusion: ${conclusion}`,
      new Date().toLocaleString()
    );

    return { status, conclusion };
  } catch (error) {
    console.error("Error checking workflow status:", error.message);
    throw error;
  }
}

const statusLab = async (req, res) => {
  const { access_token, repoName, workflowRunId } = req.body;
  const repoOwner = process.env.GITHUB_OWNER;
  try {
    const { status, conclusion } = await checkWorkflowStatus(
      repoOwner,
      repoName,
      workflowRunId,
      access_token
    );
    return res.status(StatusCodes.OK).json({ status, conclusion });
  } catch (error) {
    console.error("Error getting workflow status:", error.message);
    return res.status(400).json({ message: error.message });
  }
};

const getDefaultGithubBranch = async (repoName, owner, access_token) => {
  const octokit = new Octokit({ auth: access_token });
  const response = await octokit.repos.get({
    owner,
    repo: repoName,
  });
  return response.data.default_branch;
};

const getNextTag = (latestTag) => {
  if (latestTag === "") return "1.0.0";
  latestTag = latestTag.slice(1);
  const [major, minor, patch] = latestTag.split(".");
  return `${major}.${minor}.${parseInt(patch) + 1}`;
};

const createTag = async (req, res) => {
  try {
    const { repo, access_token, tagName } = req.body;
    const owner = process.env.GITHUB_OWNER;
    const octokit = new Octokit({
      auth: access_token,
    });
    const tagMessage = `Release version ${tagName}`;
    const branch = await getDefaultGithubBranch(repo, owner, access_token);

    const { data: latestCommit } = await octokit.repos.getBranch({
      owner,
      repo,
      branch,
    });

    await octokit.git.createTag({
      owner,
      repo,
      tag: tagName,
      message: tagMessage,
      object: latestCommit.commit.sha,
      type: "commit",
    });

    await octokit.git.createRef({
      owner,
      repo,
      ref: `refs/tags/${tagName}`,
      sha: latestCommit.commit.sha,
    });
    return res.status(StatusCodes.OK).json({ message: "success" });
  } catch (err) {
    if (err.status === 422) {
      return res.status(StatusCodes.OK).json({ message: "success" });
    }
    console.error("Error creating tag:", err.message);
    return res.status(StatusCodes.BAD_REQUEST).json({ message: err.message });
  }
};

const addAnalytics = async (req, res) => {
  const {
    university,
    repoLink,
    labName,
    labLink,
    repoName,
    latestTag,
    hostingURL,
    hostingRequester,
    revert,
    prevTag,
    hostingRequestDate,
    experimentCount,
    phase,
    remarks,
  } = req.body;

  if (!repoName) {
    throw new BadRequestError(`repository name missing`);
  }

  const currentTag = latestTag || "";
  const newTag = revert ? prevTag : `v${getNextTag(currentTag)}`;
  const count = parseInt(experimentCount, 10);

  await recordHosting({
    repoName,
    repoUrl: repoLink || githubRepoUrl(repoName),
    institute: university,
    labName,
    labUrl: labLink,
    phase,
    liveTag: newTag,
    previousTag: currentTag || null,
    hostedBy: req.githubUser ? req.githubUser.login : null,
    hostingRequestUrl: hostingURL,
    hostingRequester,
    hostingRequestDate: toIsoDate(hostingRequestDate),
    remarks,
    experimentCount: Number.isFinite(count) ? count : null,
    status: revert ? "Reverted" : "Approved",
  });

  return res
    .status(StatusCodes.OK)
    .json({ message: "Analytics added successfully" });
};

const latestTag = async (repo, owner, access_token) => {
  const octokit = new Octokit({ auth: access_token });
  const response = await octokit.repos.listTags({
    owner,
    repo,
  });
  const tags = response.data.map((tag) => tag.name);
  const latestTag = tags[0] || "";
  const prevTag = tags[1] || "";
  return [latestTag, prevTag];
};

const getLatestTag = async (req, res) => {
  const { access_token, repoName } = req.query;
  const tag = await latestTag(repoName, process.env.GITHUB_OWNER, access_token);
  return res
    .status(StatusCodes.OK)
    .json({ latestTag: tag[0], prevTag: tag[1], repoName });
};

const tagCell = (repoName, tag) => ({
  text: tag || "",
  link: tag
    ? `${githubRepoUrl(repoName)}/releases/tag/${encodeURIComponent(tag)}`
    : undefined,
});

// Same columns the Hosting Info table showed from the sheet, one row per
// hosted lab (its current live version).
const getDeployedLabList = async (req, res) => {
  const labs = await listHostedLabs();

  const deployedLabs = labs.map((lab, index) => ({
    id: index,
    Institute: { text: lab.institute || "" },
    "Lab Name": { text: lab.lab_name, link: lab.repo_url || undefined },
    Phase: { text: lab.phase || "" },
    "Hosted URL": {
      text: lab.lab_url ? "Hosted" : "",
      link: lab.lab_url || undefined,
    },
    Remarks: { text: lab.remarks || "" },
    "No.of Experiment": {
      text: lab.experiment_count === null ? "" : String(lab.experiment_count),
    },
    "Hosting request date": { text: lab.hosting_request_date || "" },
    "Hosting Date": { text: lab.hosted_on || "" },
    "Current Tag": tagCell(lab.repo_name, lab.live_tag),
    "Previous Tag": tagCell(lab.repo_name, lab.previous_tag),
    "Link to Hosting Request": {
      text: lab.hosting_request_url ? "Link" : "",
      link: lab.hosting_request_url || undefined,
    },
    "Hosting Requester": { text: lab.hosting_requester || "" },
    "Hosted By": { text: lab.hosted_by || "" },
    Status: { text: lab.hosting_status || "" },
  }));

  return res.status(StatusCodes.OK).json({ deployedLabs });
};

const revertTag = async (req, res) => {
  try {
    const { access_token, repoName, tagName } = req.body;
    const octokit = new Octokit({
      auth: access_token,
    });
    const repoOwner = process.env.GITHUB_OWNER;
    const tagToRevert = tagName;
    const branch = await getDefaultGithubBranch(
      repoName,
      repoOwner,
      access_token
    );

    const { data: tagInfo } = await octokit.repos.listTags({
      owner: repoOwner,
      repo: repoName,
    });

    const tag = tagInfo.find((t) => t.name === tagToRevert);

    if (!tag) {
      throw new Error(`Tag '${tagToRevert}' not found.`);
    }

    const commitSHA = tag.commit.sha;

    await octokit.git.updateRef({
      owner: repoOwner,
      repo: repoName,
      ref: "heads/" + branch,
      sha: commitSHA,
      force: true,
    });

    console.log(
      `Repository reverted to commit ${commitSHA} associated with tag ${tagToRevert}.`
    );
    res.status(StatusCodes.OK).json({ message: "success" });
  } catch (error) {
    console.error("Error reverting repository:", error.message);
    return res.status(500).json({ message: error.message });
  }
};

const getDeployedLabs = async (req, res) => {
  const { access_token, repoName } = req.query;

  if (!repoName) {
    throw new BadRequestError(`repository name missing`);
  }
  if (!access_token) {
    throw new BadRequestError(`github access_token missing`);
  }

  const descriptor = await getDescriptor(access_token, repoName, false);
  let experimentList = [];
  const sections = descriptor["experiment-sections"];
  if (sections) {
    for (let section of sections) {
      const sectionName = section["sect-name"];
      const experiments = section.experiments;
      if (experiments) {
        for (let experiment of experiments) {
          if (experiment.deploy)
            experimentList.push({
              ...experiment,
              "Section Name": sectionName,
            });
        }
      }
    }
  } else if (descriptor.experiments) {
    const experiments = descriptor.experiments;
    for (let experiment of experiments) {
      if (experiment.deploy) experimentList.push(experiment);
    }
  }
  return res.status(StatusCodes.OK).json({
    experimentList,
    len: experimentList.length,
    labName: descriptor.lab_display_name || descriptor.lab || "",
    phase: descriptor.phase || "",
  });
};

// Dashboard: every hosted lab, for the lab list and the summaries (which the
// page works out itself: 300 or so rows are small enough to send at once).
const getDashboard = async (req, res) => {
  const rows = await listDashboardLabs();
  const labs = rows.map((r) => ({
    repoName: r.repo_name,
    repoUrl: r.repo_url,
    labName: r.lab_name,
    labUrl: r.lab_url || "",
    institute: r.institute || "",
    domain: r.discipline || "",
    phase: r.phase || "",
    experiments: r.experiment_count,
    liveTag: r.live_tag || "",
    lastUpdated: r.hosted_on,
    firstHosted: r.first_hosted_on || "",
    reportedOn: r.reported_on || "",
    timesHosted: r.times_hosted,
  }));
  return res.status(StatusCodes.OK).json({ labs });
};

// Today's date in India, as YYYY-MM-DD.
const todayInIndia = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// Admins and Reporters: set or clear one lab's Reported date.
const updateReportedDate = async (req, res) => {
  const repoName = String((req.body && req.body.repoName) || "").trim();
  if (!repoName || repoName.length > 200) throw new BadRequestError("Say which lab");
  let value = req.body.reportedOn;
  if (value === "" || value === undefined) value = null;
  if (value !== null) {
    value = String(value);
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
      new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
    if (!ok) throw new BadRequestError("Enter the date as YYYY-MM-DD");
    if (value < "2000-01-01") throw new BadRequestError("The date is too early");
    if (value > todayInIndia()) throw new BadRequestError("The reported date cannot be in the future");
  }
  const saved = await setReportedDate(repoName, value, req.appUser.login);
  if (!saved) throw new NotFoundError(`No hosted lab with the repository ${repoName}`);
  return res.status(StatusCodes.OK).json({ repoName: saved.repo_name, reportedOn: saved.reported_on || "" });
};

const getWorkflowList = async (req, res) => {
  const { access_token, repoName } = req.query;
  const octokit = new Octokit({
    auth: access_token,
  });
  const owner = process.env.GITHUB_OWNER;
  const response = await octokit.actions.listRepoWorkflows({
    owner,
    repo: repoName,
  });
  const workflows = response.data.workflows.map((workflow) => workflow.name);
  return res.status(StatusCodes.OK).json({ workflows });
};

// A hosting request link: an issue, or a comment on one
// (…/issues/12#issuecomment-345), in the GitHub organization.
const parseHostingRequestUrl = (url, owner) => {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)\/?(?:#issuecomment-(\d+))?$/.exec(
    String(url || "").trim()
  );
  if (!m) return null;
  if (owner && m[1].toLowerCase() !== owner.toLowerCase()) return null;
  return { owner: m[1], repo: m[2], number: Number(m[3]), commentId: m[4] ? Number(m[4]) : null };
};

// Who to tag in the message after a deployment: the author of the comment in
// the link, or else of the issue. Read with the signed-in user's GitHub access.
const getHostingRequest = async (req, res) => {
  const { url, access_token } = req.query;
  const parsed = parseHostingRequestUrl(url, process.env.GITHUB_OWNER);
  if (!parsed) {
    throw new BadRequestError(
      `Use a link to an issue in the ${process.env.GITHUB_OWNER || "virtual-labs"} organization, or to a comment on one.`
    );
  }
  const octokit = new Octokit({ auth: access_token });
  const { owner, repo, number, commentId } = parsed;
  let user;
  let from;
  try {
    if (commentId) {
      const { data } = await octokit.issues.getComment({ owner, repo, comment_id: commentId });
      user = data.user;
      from = "comment";
    } else {
      const { data } = await octokit.issues.get({ owner, repo, issue_number: number });
      user = data.user;
      from = "issue";
    }
  } catch (err) {
    throw new BadRequestError(
      err.status === 404 ? "That issue or comment was not found." : "Couldn't read that issue or comment from GitHub."
    );
  }
  let name = "";
  try {
    const { data } = await octokit.users.getByUsername({ username: user.login });
    name = data.name || "";
  } catch (err) {
    // The name only fills Requester Name when it is empty; go on without it.
  }
  return res.status(StatusCodes.OK).json({ handle: user.login, name, from });
};

module.exports = {
  getHostingRequest,
  parseHostingRequestUrl,
  getLabs,
  getDashboard,
  updateReportedDate,
  getLabDescriptor,
  commitDescriptor,
  addLab,
  deployLab,
  statusLab,
  addAnalytics,
  getLatestTag,
  createTag,
  getDeployedLabList,
  revertTag,
  getDeployedLabs,
  getWorkflowList,
};
