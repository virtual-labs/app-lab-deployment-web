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
const buildExperimentRepo = ({ title, shortName, institute }) => {
  const cleanName = cleanTitle(title);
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
  return {
    ok: true,
    repoName,
    shortName: short,
    institute: code,
    title: cleanName,
    description: `${cleanName} - Virtual Labs experiment (${code})`,
  };
};

module.exports = { INSTITUTES, toShortName, cleanTitle, buildExperimentRepo, MAX_SHORT, MAX_TITLE };
