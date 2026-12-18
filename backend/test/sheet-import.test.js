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

const labListRows = [
  { values: [str("No."), str("College Name"), str("Lab"), str("Discipline"), str("Repo"), str("Descriptor")] },
  { values: [num(1), str("IIT Delhi"), link("https://vlab/a", "Lab A"), str("CSE"), link("https://github.com/virtual-labs/lab-a", "Repo Link"), link("https://github.com/virtual-labs/lab-a/blob/main/lab-descriptor.json", "Lab Descriptor Link")] },
  { values: [num(2), empty(), link("https://vlab/b", "Lab B"), str("ECE"), link("https://github.com/virtual-labs/lab-b/", "Repo Link"), link("https://d/b", "Lab Descriptor Link")] },
  { values: [num(3), str("IIT Kanpur"), link("https://vlab/c", "Lab C"), str("Civil"), empty(), empty()] },
  { values: [num(4), empty(), link("https://vlab/a2", "Lab A again"), str("CSE"), link("https://github.com/virtual-labs/LAB-A", "Repo Link"), empty()] },
];

test("fills blank institutes from the row above and skips the header", () => {
  const { labs } = parseLabList(labListRows);
  assert.equal(labs.length, 2);
  assert.equal(labs[0].institute, "IIT Delhi");
  assert.equal(labs[1].institute, "IIT Delhi");
  assert.equal(labs[1].repoName, "lab-b");
  assert.equal(labs[1].repoUrl, "https://github.com/virtual-labs/lab-b");
});

test("reports labs with no repo link and duplicate repos", () => {
  const { problems } = parseLabList(labListRows);
  assert.equal(problems.length, 2);
  assert.match(problems[0].issue, /no repository link/);
  assert.match(problems[1].issue, /duplicate of row 2/);
});

const hostingRow = (repo, { date = "1/15/2025", tag = "v1.0.1", prev = "v1.0.0", status = "Approved", req = "1/10/2025" } = {}) => ({
  values: [
    empty(),
    str("IIT Delhi"),
    link(`https://github.com/virtual-labs/${repo}`, repo.toUpperCase()),
    str("Phase-III"),
    link(`https://vlab/${repo}`, "Hosted"),
    str("ok"),
    num(8),
    str(req),
    str(date),
    link(`https://github.com/virtual-labs/${repo}/releases/tag/${tag}`, tag),
    link(`https://github.com/virtual-labs/${repo}/releases/tag/${prev}`, prev),
    link("https://github.com/virtual-labs/engineers-forum/issues/1", "Link"),
    str("Requester Name"),
    str(status),
  ],
});

test("keeps the last hosting row per repo as the live version", () => {
  const rows = [
    { values: [str("S.No.")] },
    { values: [str("")] },
    hostingRow("lab-a", { tag: "v1.0.1" }),
    hostingRow("lab-a", { tag: "v1.0.2", prev: "v1.0.1", date: "2/1/2025" }),
  ];
  const { latest, problems } = parseHostingRows(rows);
  assert.equal(problems.length, 0);
  const a = latest.get("lab-a");
  assert.equal(a.liveTag, "v1.0.2");
  assert.equal(a.previousTag, "v1.0.1");
  assert.equal(a.hostedOn, "2025-02-01");
  assert.equal(a.hostingRequestDate, "2025-01-10");
  assert.equal(a.experimentCount, 8);
  assert.equal(a.labUrl, "https://vlab/lab-a");
  assert.equal(a.hostingRequestUrl, "https://github.com/virtual-labs/engineers-forum/issues/1");
  assert.equal(a.hostingRequester, "Requester Name");
});

test("reports unreadable dates and rows not linked to GitHub", () => {
  const rows = [
    {},
    {},
    hostingRow("lab-a", { date: "next week" }),
    { values: [empty(), str("X"), str("Unlinked lab"), str("P")] },
  ];
  const { problems } = parseHostingRows(rows);
  assert.equal(problems.length, 2);
  assert.match(problems[0].issue, /unreadable hosting date/);
  assert.match(problems[1].issue, /not linked to a GitHub repository/);
});

test("merges hosting into listed labs and adds hosted labs missing from the list", () => {
  const { labs } = parseLabList(labListRows);
  const { latest } = parseHostingRows([{}, {}, hostingRow("lab-a"), hostingRow("lab-z")]);
  const { rows, problems } = mergeForImport(labs, latest);
  assert.equal(rows.length, 3);
  assert.equal(rows.find((r) => r.repoName === "lab-a").liveTag, "v1.0.1");
  assert.equal(rows.find((r) => r.repoName === "lab-b").liveTag, undefined);
  assert.equal(problems.length, 1);
  assert.match(problems[0].issue, /missing from the lab list/);
});
