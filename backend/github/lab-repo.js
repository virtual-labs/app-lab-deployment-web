// Lab repositories: reading a forum hosting request (an issue such as
// virtual-labs/engineers-forum#1221) and building the lab's
// lab-descriptor.json, in the same shape and field order as the labs made by
// hand (e.g. lab-techniques-virology-iitg).
const { INSTITUTES, SLUG, SMALL_WORDS, wordsOf, cleanTitle } = require("./repo-names");

// The official Virtual Labs broad areas, as used in existing descriptors.
const BROAD_AREAS = {
  CSE: { name: "Computer Science and Engineering", link: "http://vlab.co.in/broad-area-computer-science-and-engineering" },
  ECE: { name: "Electronics and Communication Engineering", link: "https://www.vlab.co.in/broad-area-electronics-and-communications" },
  EE: { name: "Electrical Engineering", link: "https://www.vlab.co.in/broad-area-electrical-engineering" },
  MECH: { name: "Mechanical Engineering", link: "https://www.vlab.co.in/broad-area-mechanical-engineering" },
  CIVIL: { name: "Civil Engineering", link: "https://www.vlab.co.in/broad-area-civil-engineering" },
  CHEMENG: { name: "Chemical Engineering", link: "https://www.vlab.co.in/broad-area-chemical-engineering" },
  CHEMSCI: { name: "Chemical Sciences", link: "https://www.vlab.co.in/broad-area-chemical-sciences" },
  PHYSCI: { name: "Physical Sciences", link: "https://www.vlab.co.in/broad-area-physical-sciences" },
  BIO: { name: "Biotechnology and Biomedical Engineering", link: "https://www.vlab.co.in/broad-area-biotechnology-and-biomedical-engineering" },
  MATH: { name: "Mathematics", link: "https://www.vlab.co.in/broad-area-mathematics" },
  DESIGN: { name: "Design Engineering", link: "https://www.vlab.co.in/broad-area-design-engineering" },
};

const PHASES = ["2", "3", "3-ext"];
const COURSE_DESCRIPTION = "The syllabi of this lab aligns to the following universities in India.";
const LIMITS = { labName: 150, text: 10000, line: 1000, lines: 50, experiments: 40 };

// ---------- reading the issue ----------

const stripComments = (text) =>
  String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "");

// The numbered items of the hosting request form: "6. **Introduction**: …".
const ITEM = /^\s*(\d{1,2})\.\s*\*\*([^*]+?)\*\*\s*:?(.*)$/;
const splitItems = (body) => {
  const items = {};
  let current = null;
  for (const line of stripComments(body).split("\n")) {
    const m = line.match(ITEM);
    if (m) {
      current = m[2].trim().toLowerCase();
      items[current] = [m[3]];
    } else if (current) {
      items[current].push(line);
    }
  }
  const find = (...names) => {
    const key = Object.keys(items).find((k) => names.some((n) => k.includes(n)));
    return key ? items[key] : [];
  };
  return find;
};

const tableRows = (lines) =>
  lines
    .filter((l) => l.trim().startsWith("|"))
    .map((l) =>
      l
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.replace(/\s+/g, " ").trim())
    )
    .filter((cells) => !cells.every((c) => /^:?-{2,}:?$/.test(c) || c === ""))
    // Data rows start with a number; the heading row ("No.") does not.
    .filter((cells) => /^\d+$/.test(cells[0]));

const textLines = (lines) => lines.filter((l) => !l.trim().startsWith("|"));

// Paragraphs: lines separated by blank lines, each joined with spaces.
const paragraphs = (lines) =>
  textLines(lines)
    .join("\n")
    .split(/\n\s*\n/)
    .map((p) => p.split("\n").map((l) => l.trim()).filter(Boolean).join(" "))
    .filter(Boolean);

const BULLET = /^\s*(?:[-*•\u2022]|\d{1,2}[.)])\s+/;

// "To impart…\n\n- Master…\n- Make…" -> "To impart…\n\n<ul><li>Master…</li><li>Make…</li></ul>"
const toHtmlText = (lines) => {
  const blocks = [];
  let bullets = null;
  let para = [];
  const endPara = () => {
    if (para.length) blocks.push(para.join(" "));
    para = [];
  };
  for (const raw of textLines(lines)) {
    const line = raw.trim();
    if (!line) {
      endPara();
      continue;
    }
    if (BULLET.test(line)) {
      endPara();
      if (!bullets) {
        bullets = [];
        blocks.push(bullets);
      }
      bullets.push(line.replace(BULLET, "").trim());
    } else {
      if (bullets && para.length === 0) bullets = null;
      para.push(line);
    }
  }
  endPara();
  return blocks
    .map((b) => (Array.isArray(b) ? `<ul>${b.map((x) => `<li>${x}</li>`).join("")}</ul>` : b))
    .join("\n\n");
};

const githubRepoName = (text, owner) => {
  const m = String(text || "").match(/https?:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/);
  if (!m) return { owner: "", repo: "" };
  return { owner: m[1], repo: m[2].replace(/\.git$/, "").replace(/\/+$/, ""), sameOwner: !owner || m[1].toLowerCase() === owner.toLowerCase() };
};

// "Main/v1.0.0" -> "v1.0.0"; "v1.0.0" -> "v1.0.0"; "Main" -> "" (no tag).
const tagOf = (cell) => {
  const parts = String(cell || "").split("/").map((p) => p.trim()).filter(Boolean);
  const last = parts.length ? parts[parts.length - 1] : "";
  return /^(main|master|dev|testing)$/i.test(last) ? "" : last;
};

const SUFFIX_TO_INSTITUTE = Object.fromEntries(
  Object.entries(INSTITUTES).map(([code, v]) => [v.suffix, code]).concat([["au", "AMRT"]])
);

const instituteFromRepos = (repos) => {
  const counts = {};
  for (const r of repos) {
    const code = SUFFIX_TO_INSTITUTE[String(r).split("-").pop().toLowerCase()];
    if (code) counts[code] = (counts[code] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
};

const PHASE_OF = (text) => {
  const t = String(text || "").toLowerCase();
  if (/ext/.test(t)) return "3-ext";
  if (/\b3\b|\biii\b/.test(t)) return "3";
  if (/\b2\b|\bii\b/.test(t)) return "2";
  return "";
};

const BROAD_AREA_WORDS = [
  [/bio/, "BIO"],
  [/computer|information tech/, "CSE"],
  [/electronic|communication/, "ECE"],
  [/electrical/, "EE"],
  [/mechanical/, "MECH"],
  [/civil/, "CIVIL"],
  [/chemical engineering/, "CHEMENG"],
  [/chemi/, "CHEMSCI"],
  [/physic/, "PHYSCI"],
  [/math/, "MATH"],
  [/design/, "DESIGN"],
];
const broadAreaOf = (text) => {
  const t = String(text || "").toLowerCase();
  const hit = BROAD_AREA_WORDS.find(([re]) => re.test(t));
  return hit ? hit[1] : "";
};

// Everything the form needs, read from a hosting request issue.
const parseLabIssue = (body, { owner = "virtual-labs" } = {}) => {
  const item = splitItems(body);
  const notes = [];

  const experiments = tableRows(item("hosting unit")).map((cells) => {
    const urlCell = cells.find((c) => /github\.com/i.test(c)) || "";
    const { repo, sameOwner } = githubRepoName(urlCell, owner);
    const name = cleanTitle(cells[1] || "");
    const tag = tagOf(cells[cells.length - 1] === urlCell ? "" : cells[cells.length - 1]);
    if (repo && sameOwner === false) notes.push(`${repo} is not in ${owner}`);
    return { name, repo, tag };
  });

  const labName = cleanTitle(paragraphs(item("name of the lab"))[0] || "");
  const phaseText = paragraphs(item("phase")).join(" ");
  const discipline = paragraphs(item("discipline")).join(" ");
  const audience = textLines(item("target audience"))
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(BULLET, "").trim())
    .filter(Boolean);

  const courseLines = item("course alignment");
  const universities = [
    ...paragraphs(courseLines),
    ...tableRows(courseLines).map((cells) => formatUniversity(cells.slice(1))),
  ].filter(Boolean);

  const institute = instituteFromRepos(experiments.map((e) => e.repo));
  if (!labName) notes.push("The issue has no lab name (item 11)");
  if (!experiments.length) notes.push("No experiments were found in the Hosting Unit table (item 1)");
  if (!institute) notes.push("The institute could not be worked out from the experiment repositories");

  return {
    labName,
    phase: PHASE_OF(phaseText),
    phaseText,
    discipline,
    broadArea: broadAreaOf(discipline),
    institute,
    introduction: paragraphs(item("introduction")).join("\n\n"),
    objective: toHtmlText(item("objective")),
    universities,
    targetAudience: {
      UG: audience.filter((l) => /^UG\b/i.test(l)),
      PG: audience.filter((l) => !/^UG\b/i.test(l)),
    },
    experiments,
    notes,
  };
};

// One course alignment table row: "Name: codes — course".
const formatUniversity = ([name = "", codes = "", course = ""]) => {
  const uni = name.replace(/[\s,]+$/, "").trim();
  const code = codes
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .join(", ");
  const crs = course.trim();
  if (!uni) return "";
  return `${uni}${code ? `: ${code}` : ""}${crs ? ` — ${crs}` : ""}`;
};

// ---------- names ----------

const LAB_WORDS = new Set(["virtual", "lab", "labs", "laboratory", "laboratories"]);
const MAX_LAB_WORDS = 4;

const NUMERAL = /^(?:\d+|i{1,3}|iv|vi{0,3}|ix|x)$/;

// "Techniques in Virology" -> "techniques-virology";
// "Basic Chemistry Laboratory-I" -> "basic-chemistry-i" (a closing number or
// Roman numeral is always kept).
const toLabShortName = (labName, suffix = "") => {
  const words = String(labName || "")
    .slice(0, 300)
    .toLowerCase()
    .replace(/&/g, " and ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !SMALL_WORDS.has(w) && !LAB_WORDS.has(w) && w !== suffix);
  const last = words[words.length - 1];
  const closing = words.length > 1 && NUMERAL.test(last) ? [last] : [];
  const main = (closing.length ? words.slice(0, -1) : words).slice(0, MAX_LAB_WORDS);
  return [...main, ...closing].join("-").slice(0, 60).replace(/-+$/, "");
};

const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10" };
const INITIAL_SKIP = new Set(["and", "the", "a", "an", ...LAB_WORDS]);

// "Techniques in Virology" -> "tiv"; "Basic Chemistry Laboratory-I" -> "bc1";
// "Project and System Engineering and Management - II" -> "psem2".
const toInitials = (labName) =>
  String(labName || "")
    .toLowerCase()
    .replace(/&/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !INITIAL_SKIP.has(w))
    .map((w, i, all) => (ROMAN[w] && i === all.length - 1 ? ROMAN[w] : /^\d+$/.test(w) ? w : w[0]))
    .join("");

const BASE_URL = /^[a-z0-9]+(?:-[a-z0-9]+)*\.vlabs\.ac\.in$/;

// ---------- checking the form and building the descriptor ----------

const cleanLines = (list) =>
  (Array.isArray(list) ? list : String(list || "").split("\n"))
    .map((l) => cleanTitle(String(l)))
    .filter(Boolean);

const cleanBlock = (text) =>
  String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();

// The experiment's short name, from its repository name:
// exp-plaque-assay-iitg -> plaque-assay.
const experimentShortName = (repo) => {
  let name = String(repo || "").toLowerCase().replace(/^exp-/, "");
  const suffix = name.split("-").pop();
  if (SUFFIX_TO_INSTITUTE[suffix] && name.includes("-")) name = name.slice(0, -(suffix.length + 1));
  return name;
};

// Checks everything a person can edit and builds the repository name, base
// address and descriptor. Returns { ok, problems[], repoName, baseUrl, descriptor }.
const buildLab = (input, { owner = "virtual-labs" } = {}) => {
  const problems = [];
  const labName = cleanTitle(input.labName);
  if (!labName) problems.push("Enter the lab name");
  else if (labName.length > LIMITS.labName) problems.push(`Keep the lab name to ${LIMITS.labName} characters`);

  const institute = String(input.institute || "").toUpperCase();
  const inst = INSTITUTES[institute];
  if (!inst) problems.push("Choose the institute");

  const phase = String(input.phase || "");
  if (!PHASES.includes(phase)) problems.push("Choose the phase");

  const area = BROAD_AREAS[String(input.broadArea || "").toUpperCase()];
  if (!area) problems.push("Choose the broad area");

  const suffix = inst ? inst.suffix : "";
  const short = String(input.shortName || toLabShortName(labName, suffix)).slice(0, 61);
  if (!short || short.length > 60 || !SLUG.test(short)) {
    problems.push("The repository short name must be lowercase letters or digits, with single hyphens between words");
  } else if (short.split("-").length > MAX_LAB_WORDS + 2) {
    problems.push("Keep the repository short name to a few words");
  } else if (short.startsWith("lab-") || (suffix && short.endsWith(`-${suffix}`))) {
    problems.push(`Leave "lab-" and "-${suffix}" out of the short name: they are added for you`);
  }
  const repoName = `lab-${short}-${suffix}`;

  const initials = toInitials(labName);
  const suggested = inst ? `${initials.length > 1 ? initials : short}-${suffix}.vlabs.ac.in` : "";
  const baseUrl = String(input.baseUrl || suggested)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "")
    .slice(0, 120);
  if (!BASE_URL.test(baseUrl)) problems.push("The base address must look like tiv-iitg.vlabs.ac.in");

  const introduction = cleanBlock(input.introduction);
  const objective = cleanBlock(input.objective);
  if (!introduction) problems.push("Enter the introduction");
  if (!objective) problems.push("Enter the objective");
  if (introduction.length > LIMITS.text || objective.length > LIMITS.text) problems.push("The introduction or objective is too long");

  const universities = cleanLines(input.universities);
  const UG = cleanLines(input.targetAudience && input.targetAudience.UG);
  const PG = cleanLines(input.targetAudience && input.targetAudience.PG);
  if ([universities, UG, PG].some((l) => l.length > LIMITS.lines || l.some((x) => x.length > LIMITS.line))) {
    problems.push("A course alignment or target audience list is too long");
  }

  const rows = Array.isArray(input.experiments) ? input.experiments : [];
  if (rows.length === 0) problems.push("Add the lab's experiments");
  if (rows.length > LIMITS.experiments) problems.push(`A lab can list at most ${LIMITS.experiments} experiments here`);
  const seen = new Set();
  const experiments = rows.slice(0, LIMITS.experiments).map((row, i) => {
    const name = cleanTitle(row && row.name);
    const { repo, sameOwner } = githubRepoName(
      String(row && row.repo || "").includes("github.com") ? row.repo : `https://github.com/${owner}/${String((row && row.repo) || "").trim()}`,
      owner
    );
    const tag = String((row && row.tag) || "").trim();
    const where = `Experiment ${i + 1}`;
    if (!name) problems.push(`${where}: enter its name`);
    if (!repo || !/^[A-Za-z0-9._-]{1,100}$/.test(repo)) problems.push(`${where}: enter its repository`);
    else if (sameOwner === false) problems.push(`${where}: the repository must be in ${owner}`);
    else if (seen.has(repo.toLowerCase())) problems.push(`${where}: ${repo} is listed twice`);
    if (repo) seen.add(repo.toLowerCase());
    if (!tag) problems.push(`${where}: enter its tag, e.g. v1.0.0`);
    else if (!/^[A-Za-z0-9._-]{1,60}$/.test(tag)) problems.push(`${where}: "${tag.slice(0, 40)}" is not a tag`);
    return {
      name,
      "short-name": experimentShortName(repo),
      repo: `https://github.com/${owner}/${repo}`,
      tag,
      deploy: true,
    };
  });

  if (problems.length) return { ok: false, problems, repoName, baseUrl };

  // Same field order as the labs made by hand.
  const descriptor = {
    broadArea: { name: area.name, link: area.link, code: String(input.broadArea).toUpperCase() },
    lab: labName,
    lab_display_name: labName,
    phase: phase === "3-ext" ? "3-ext" : Number(phase),
    collegeName: institute,
    baseUrl,
    introduction,
    experiments,
    targetAudience: { UG, PG },
    objective,
    courseAlignment: { description: COURSE_DESCRIPTION, universities },
  };
  return {
    ok: true,
    problems: [],
    repoName,
    shortName: short,
    baseUrl,
    labName,
    institute,
    description: `This repository contains lab content of ${labName} Virtual Lab ${institute}.`,
    descriptor,
    content: `${JSON.stringify(descriptor, null, 2)}\n`,
  };
};

// The base address the form suggests for a lab name and institute.
const suggestBaseUrl = (labName, institute) => {
  const inst = INSTITUTES[String(institute || "").toUpperCase()];
  if (!inst) return "";
  const initials = toInitials(labName);
  return `${initials.length > 1 ? initials : toLabShortName(labName, inst.suffix)}-${inst.suffix}.vlabs.ac.in`;
};

module.exports = {
  BROAD_AREAS,
  suggestBaseUrl,
  PHASES,
  parseLabIssue,
  buildLab,
  toLabShortName,
  toInitials,
  experimentShortName,
  formatUniversity,
  toHtmlText,
};
