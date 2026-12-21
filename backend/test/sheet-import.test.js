const test = require("node:test");
const assert = require("node:assert/strict");
const {
  cellLinkAndText,
  parseSheetDate,
  parseLabList,
  parseHostingRows,
  mergeForImport,
} = require("../scripts/lib/sheet-import");

const str = (text) => ({ userEnteredValue: { stringValue: text }, formattedValue: text });
const link = (url, text) => ({
  hyperlink: url,
  userEnteredValue: { formulaValue: `=HYPERLINK("${url}", "${text}")` },
  formattedValue: text,
});
const linkedText = (url, text) => ({ hyperlink: url, ...str(text) });
const num = (n) => ({ userEnteredValue: { numberValue: n }, formattedValue: String(n) });
const empty = () => ({});

test("reads link and text from a HYPERLINK formula", () => {
  assert.deepEqual(cellLinkAndText(link("https://a.org/x", "X Lab")), {
    link: "https://a.org/x",
    text: "X Lab",
  });
});

test("reads the link from the formula when the cell has no hyperlink field", () => {
  const cell = { userEnteredValue: { formulaValue: '=HYPERLINK("https://b.org";"B")' } };
  assert.deepEqual(cellLinkAndText(cell), { link: "https://b.org", text: "B" });
});

test("parses month/day/year, day/month/year when unambiguous, and ISO dates", () => {
  assert.equal(parseSheetDate("3/7/2025"), "2025-03-07");
  assert.equal(parseSheetDate("25/12/2024"), "2024-12-25");
  assert.equal(parseSheetDate("2024-01-05"), "2024-01-05");
  assert.equal(parseSheetDate("13/13/2024"), null);
  assert.equal(parseSheetDate("2/30/2024"), null);
  assert.equal(parseSheetDate("soon"), null);
  assert.equal(parseSheetDate(""), null);
});

// "GA4 Lab List": title row, heading row, then data from row 3.
const labRow = (n, college, lab, repo, { phase = "2", count = 8 } = {}) => ({
  values: [
    num(n),
    college ? str(college) : empty(),
    linkedText(`https://${lab.toLowerCase().replace(/ /g, "")}.vlabs.ac.in`, lab),
    str("CSE"),
    repo ? linkedText(`https://github.com/virtual-labs/${repo}`, "Repo Link") : empty(),
    repo ? linkedText(`https://github.com/virtual-labs/${repo}/blob/master/lab-descriptor.json`, "Lab Descriptor Link") : empty(),
    str(phase),
    num(count),
    str("S3"),
    str("Yes"),
  ],
});

const labListRows = [
  { values: [str("Lab Info"), str("Lab Info"), str("Lab Info"), empty(), empty(), empty()] },
  { values: [empty(), str("College Name"), str("Lab Name "), str("Discipline Name"), str("Repo"), str("Lab Descriptor Link"), str("Phase No"), str("No of Experiments ")] },
  labRow(1, "IIT Delhi", "Lab A", "lab-a", { phase: "3-ext", count: 10 }),
  labRow(2, "", "Lab B", "lab-b/"),
  labRow(3, "IIT Kanpur", "Lab C", null),
  labRow(4, "", "Lab A again", "LAB-A"),
];

test("skips the title and heading rows and fills blank colleges from above", () => {
  const { labs } = parseLabList(labListRows);
  assert.equal(labs.length, 2);
  assert.equal(labs[0].institute, "IIT Delhi");
  assert.equal(labs[0].phase, "3-ext");
  assert.equal(labs[0].experimentCount, 10);
  assert.equal(labs[0].labUrl, "https://laba.vlabs.ac.in");
  assert.equal(labs[0].sheetRowNumber, 3);
  assert.equal(labs[1].institute, "IIT Delhi");
  assert.equal(labs[1].repoName, "lab-b");
  assert.equal(labs[1].repoUrl, "https://github.com/virtual-labs/lab-b");
});

test("reports labs with no repo link and duplicate repos", () => {
  const { problems } = parseLabList(labListRows);
  assert.equal(problems.length, 2);
  assert.match(problems[0].issue, /no GitHub repository link/);
  assert.match(problems[1].issue, /duplicate of row 3/);
});

// "AWS Hosted Labs": heading in row 1, one row per hosting.
const hostingRow = (repo, { date = "1/15/2025", tag = "v1.0.1", prev = "v1.0.0", status = "Approved", req = "1/10/2025", name } = {}) => ({
  values: [
    str("IIT Delhi"),
    link(`https://github.com/virtual-labs/${repo}`, name || repo.toUpperCase()),
    str("3-ext"),
    link(`https://${repo}.vlabs.ac.in`, "Hosted"),
    str("AWS S3"),
    num(8),
    str(req),
    str(date),
    link(`https://github.com/virtual-labs/${repo}/releases/tag/${tag}`, tag),
    link(`https://github.com/virtual-labs/${repo}/releases/tag/${prev}`, prev),
    linkedText("https://github.com/virtual-labs/engineers-forum/issues/1#issuecomment-2", "Link"),
    str(" requester1 "),
    str(status),
  ],
});
const heading = { values: [str("Institute Name"), str("Lab Name"), str("Phase")] };

test("keeps every hosting row as history", () => {
  const { history, problems } = parseHostingRows([
    heading,
    hostingRow("lab-a", { tag: "v1.0.1" }),
    {},
    hostingRow("lab-a", { tag: "v1.0.2", prev: "v1.0.1", date: "2/1/2025" }),
  ]);
  assert.equal(problems.length, 0);
  assert.equal(history.length, 2);
  const [first, second] = history;
  assert.equal(first.sheetRow, 2);
  assert.equal(second.sheetRow, 4);
  assert.equal(second.currentTag, "v1.0.2");
  assert.equal(second.previousTag, "v1.0.1");
  assert.equal(second.hostedOn, "2025-02-01");
  assert.equal(second.hostingRequestDate, "2025-01-10");
  assert.equal(second.experimentCount, 8);
  assert.equal(second.hostedUrl, "https://lab-a.vlabs.ac.in");
  assert.equal(second.hostingRequestUrl, "https://github.com/virtual-labs/engineers-forum/issues/1#issuecomment-2");
  assert.equal(second.requester, "requester1");
});

test("reports unreadable dates and rows not linked to GitHub", () => {
  const { history, problems } = parseHostingRows([
    heading,
    hostingRow("lab-a", { date: "next week" }),
    { values: [str("X"), str("Unlinked lab"), str("2")] },
  ]);
  assert.equal(history.length, 2);
  assert.equal(problems.length, 3);
  assert.match(problems[0].issue, /unreadable hosting date/);
  assert.match(problems[1].issue, /not linked to a GitHub repo/);
  assert.match(problems[2].issue, /unreadable hosting date/);
});

test("the latest hosting by date becomes the live version", () => {
  const { labs } = parseLabList(labListRows);
  const { history } = parseHostingRows([
    heading,
    hostingRow("lab-a", { tag: "v1.0.2", date: "3/1/2025" }),
    hostingRow("lab-a", { tag: "v1.0.1", date: "2/1/2025" }),
    hostingRow("lab-z"),
  ]);
  const merged = mergeForImport(labs, history);
  assert.equal(merged.rows.length, 2);
  const a = merged.rows.find((r) => r.repoName === "lab-a");
  assert.equal(a.liveTag, "v1.0.2");
  assert.equal(a.hostedOn, "2025-03-01");
  assert.equal(a.phase, "3-ext");
  assert.equal(merged.rows.find((r) => r.repoName === "lab-b").liveTag, undefined);
});

test("skips labs that are not in the lab list, with their history", () => {
  const { labs } = parseLabList(labListRows);
  const { history } = parseHostingRows([
    heading,
    hostingRow("lab-a"),
    hostingRow("lab-temp-iiith"),
    hostingRow("lab-temp-iiith", { tag: "v1.0.2" }),
  ]);
  const merged = mergeForImport(labs, history);
  assert.equal(merged.rows.some((r) => r.repoName === "lab-temp-iiith"), false);
  assert.deepEqual(merged.history.map((h) => h.repoName), ["lab-a"]);
  assert.equal(merged.problems.length, 1);
  assert.equal(merged.problems[0].repo, "lab-temp-iiith");
  assert.deepEqual(merged.problems[0].rows, [3, 4]);
  assert.match(merged.problems[0].issue, /not in the lab list; 2 hosting row\(s\) skipped/);
});

test("matches a hosting row without a repo link by its lab name", () => {
  const { labs } = parseLabList(labListRows);
  const { history } = parseHostingRows([
    heading,
    { values: [str("IIT Delhi"), str("Lab B"), str("2"), empty(), empty(), num(3), str("1/1/2025"), str("1/2/2025"), str("v0.1.0")] },
  ]);
  const merged = mergeForImport(labs, history);
  assert.equal(merged.history[0].repoName, "lab-b");
  assert.equal(merged.rows.find((r) => r.repoName === "lab-b").liveTag, "v0.1.0");
});
