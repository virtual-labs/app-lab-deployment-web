// How new repositories are named. The server builds every name itself from a
// short name and an institute, so a request can never pick an arbitrary
// repository name.
//   Experiment: exp-<short-name>-<institute>, e.g. exp-bubble-sort-iiith

// Institute codes used in the lab list, and the ending their repositories use.
const INSTITUTES = {
  AMRT: { suffix: "amrt", name: "Amrita Vishwa Vidyapeetham" },
  COEP: { suffix: "coep", name: "COEP Technological University" },
  DLBG: { suffix: "dei", name: "Dayalbagh Educational Institute" },
  IIITH: { suffix: "iiith", name: "IIIT Hyderabad" },
  IITB: { suffix: "iitb", name: "IIT Bombay" },
  IITD: { suffix: "iitd", name: "IIT Delhi" },
  IITG: { suffix: "iitg", name: "IIT Guwahati" },
  IITK: { suffix: "iitk", name: "IIT Kanpur" },
  IITKGP: { suffix: "iitkgp", name: "IIT Kharagpur" },
  IITR: { suffix: "iitr", name: "IIT Roorkee" },
  NITK: { suffix: "nitk", name: "NIT Surathkal" },
};

const MAX_REPO_NAME = 100; // GitHub's limit
const MAX_TITLE = 120;
const MIN_SHORT = 2;
const MAX_SHORT = 60;
const MAX_LAB = 150;
const MAX_DESCRIPTION = 350; // GitHub's limit
const MAX_TOPIC = 50;
const MAX_TOPICS = 20;
const MAX_LIST = 20; // experiments in one request

// The repository's description on GitHub (its About section). The wording
// was agreed with the team, including the space before the full stop.
const describeExperiment = (labName, title) => `This experiment belongs to ${labName} . Full Name: ${title}`;

// Words joined by single hyphens: lowercase letters and digits only. Checked
// on text already cut to a safe length, and the pattern cannot backtrack.
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// "Bubble Sort (v2) & Merge" -> "bubble-sort-v2-and-merge"
const toShortName = (text) =>
  String(text || "")
    .slice(0, 200)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SHORT)
    .replace(/-+$/g, "");

// Experiment title as shown in the description: printable text, one line.
const cleanTitle = (text) =>
  String(text || "")
    .slice(0, 400)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Checks the parts of an experiment repository and builds its name and
// description. Returns { ok: true, ... } or { ok: false, problem }.
const buildExperimentRepo = ({ title, shortName, institute, labName }) => {
  const cleanName = cleanTitle(title);
  const lab = cleanTitle(labName);
  if (!lab) return { ok: false, problem: "Enter the lab name" };
  if (lab.length > MAX_LAB) return { ok: false, problem: `Keep the lab name to ${MAX_LAB} characters` };
  if (!cleanName) return { ok: false, problem: "Enter the experiment name" };
  if (cleanName.length > MAX_TITLE) {
    return { ok: false, problem: `Keep the experiment name to ${MAX_TITLE} characters` };
  }
  const code = String(institute || "").toUpperCase();
  const inst = INSTITUTES[code];
  if (!inst) return { ok: false, problem: "Choose an institute from the list" };

  const typed = !(shortName === undefined || shortName === null || shortName === "");
  let short = typed
    ? String(shortName).slice(0, MAX_SHORT + 1)
    : toShortName(cleanName)
        .replace(/^exp(?:-|$)/, "")
        .replace(new RegExp(`(?:^|-)${inst.suffix}$`), "");
  if (short.length < MIN_SHORT || short.length > MAX_SHORT || !SLUG.test(short)) {
    return {
      ok: false,
      problem: `The short name must be ${MIN_SHORT} to ${MAX_SHORT} lowercase letters or digits, with single hyphens between words`,
    };
  }
  if (short.startsWith("exp-") || short === "exp") {
    return { ok: false, problem: 'Leave "exp-" out of the short name: it is added for you' };
  }
  if (short.endsWith(`-${inst.suffix}`)) {
    return { ok: false, problem: `Leave "-${inst.suffix}" out of the short name: it is added for you` };
  }
  const repoName = `exp-${short}-${inst.suffix}`;
  if (repoName.length > MAX_REPO_NAME) return { ok: false, problem: "The name is too long" };
  const description = describeExperiment(lab, cleanName);
  if (description.length > MAX_DESCRIPTION) {
    return { ok: false, problem: "The lab name and experiment name together are too long for GitHub's description" };
  }
  return {
    ok: true,
    repoName,
    shortName: short,
    institute: code,
    title: cleanName,
    labName: lab,
    description,
  };
};

// GitHub topics: lowercase letters, digits and hyphens, starting with a
// letter or digit, up to 50 characters; at most 20 on a repository.
// "IITK, Phase 4" -> ["iitk", "phase-4"]
const parseTopics = (text) => {
  const raw = Array.isArray(text) ? text.join(",") : String(text || "");
  const topics = [];
  for (const part of raw.slice(0, 3000).split(",")) {
    const topic = part
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, "-")
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!part.trim()) continue;
    if (!topic) return { ok: false, problem: `"${part.trim().slice(0, 50)}" is not a usable topic: use letters, digits and hyphens` };
    if (topic.length > MAX_TOPIC) return { ok: false, problem: `Topics can be at most ${MAX_TOPIC} characters: ${topic.slice(0, 60)}` };
    if (!topics.includes(topic)) topics.push(topic);
  }
  if (topics.length > MAX_TOPICS) return { ok: false, problem: `GitHub allows at most ${MAX_TOPICS} topics` };
  return { ok: true, topics };
};

// The forum issue the request came from: a GitHub issue address.
const ISSUE_URL = /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}\/issues\/[0-9]{1,9}$/;
const parseIssueUrl = (text) => {
  const url = String(text || "").trim().replace(/[#?].*$/, "").replace(/\/+$/, "");
  if (!url) return { ok: false, problem: "Enter the link to the forum issue" };
  if (url.length > 220 || !ISSUE_URL.test(url)) {
    return { ok: false, problem: "The issue link must look like https://github.com/virtual-labs/engineers-forum/issues/1235" };
  }
  return { ok: true, url };
};

module.exports = {
  INSTITUTES,
  toShortName,
  cleanTitle,
  buildExperimentRepo,
  describeExperiment,
  parseTopics,
  parseIssueUrl,
  MAX_SHORT,
  MAX_TITLE,
  MAX_LIST,
};
