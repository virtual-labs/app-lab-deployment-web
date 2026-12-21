const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const ExcelJS = require("exceljs");
const JSZip = require("jszip");
const { readXlsxTab } = require("../scripts/lib/xlsx-rows");
const { parseHostingRows } = require("../scripts/lib/sheet-import");

// Builds a small workbook the way Google Sheets exports one: HYPERLINK
// formulas, a shared formula, a date and a link with a #fragment.
const buildWorkbook = async (file) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("AWS Hosted Labs");
  sheet.addRow(["Institute Name", "Lab Name", "Phase", "Hosted URL", "Remarks", "No.of Experiment", "Hosting request date", "Hosting Date", "Current Tag", "Previous Tag", "Link to Hosting Request", "Requester", "Status"]);
  const repo = "https://github.com/virtual-labs/lab-ds2-iiith";
  for (const r of [2, 3]) {
    const row = sheet.getRow(r);
    row.getCell(1).value = "IIITH";
    row.getCell(3).value = 2;
    row.getCell(6).value = 9;
    row.getCell(7).value = new Date(Date.UTC(2024, 3, 24));
    row.getCell(8).value = new Date(Date.UTC(2024, 3, 25));
    row.getCell(9).value = { formula: `HYPERLINK("${repo}/releases/tag/v1.0.${r}", "v1.0.${r}")`, result: `v1.0.${r}` };
    row.getCell(11).value = { text: "Link", hyperlink: "https://github.com/virtual-labs/engineers-forum/issues/5" };
    row.getCell(12).value = "dev1";
    row.getCell(13).value = "Approved";
  }
  sheet.getCell("B2").value = { formula: `HYPERLINK("${repo}", "DS2")`, result: "DS2", shareType: "shared", ref: "B2:B3" };
  sheet.getCell("B3").value = { sharedFormula: "B2", result: "DS2" };
  sheet.getCell("D2").value = { formula: 'HYPERLINK("https://ds2-iiith.vlabs.ac.in", "Hosted")', result: "Hosted", shareType: "shared", ref: "D2:D3" };
  sheet.getCell("D3").value = { sharedFormula: "D2", result: "Hosted" };
  await workbook.xlsx.writeFile(file);

  // Add the #fragment the way Google's export stores it.
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const name = Object.keys(zip.files).find((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f));
  const xml = await zip.file(name).async("string");
  zip.file(name, xml.replace(/<hyperlink ref="K2"/, '<hyperlink location="issuecomment-77" ref="K2"'));
  fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer" }));
};

test("reads a downloaded .xlsx like the Sheets API", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "xlsx-")), "labs.xlsx");
  await buildWorkbook(file);
  const rows = await readXlsxTab(file, "AWS Hosted Labs");
  const { history, problems } = parseHostingRows(rows);
  assert.equal(problems.length, 0);
  assert.equal(history.length, 2);
  for (const h of history) {
    // The shared formula keeps its text: no "DS2" -> "DS3" shift.
    assert.equal(h.repoName, "lab-ds2-iiith");
    assert.equal(h.labName, "DS2");
    assert.equal(h.hostedUrl, "https://ds2-iiith.vlabs.ac.in");
    assert.equal(h.hostingRequestDate, "2024-04-24");
    assert.equal(h.hostedOn, "2024-04-25");
    assert.equal(h.phase, "2");
    assert.equal(h.experimentCount, 9);
  }
  assert.equal(history[0].hostingRequestUrl, "https://github.com/virtual-labs/engineers-forum/issues/5#issuecomment-77");
  assert.equal(history[1].hostingRequestUrl, "https://github.com/virtual-labs/engineers-forum/issues/5");
  assert.equal(history[1].currentTag, "v1.0.3");
});

test("names the tabs when the tab is missing", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "xlsx-")), "labs.xlsx");
  await buildWorkbook(file);
  await assert.rejects(readXlsxTab(file, "Nope"), /Tabs: AWS Hosted Labs/);
});
