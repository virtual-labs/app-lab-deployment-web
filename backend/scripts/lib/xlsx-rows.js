// Reads a tab of a downloaded .xlsx (File > Download > Microsoft Excel in
// Google Sheets) into the same cell shape the Sheets API returns, so the
// import code works the same for both: { hyperlink, userEnteredValue,
// formattedValue }. Links survive the export as HYPERLINK formulas or as
// cell hyperlinks; a CSV export would lose them.

const plainText = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && Array.isArray(value.richText)) {
    return value.richText.map((part) => part.text).join("");
  }
  if (value instanceof Date) {
    return `${value.getUTCMonth() + 1}/${value.getUTCDate()}/${value.getUTCFullYear()}`;
  }
  return String(value);
};

// A shared formula is stored once, on its first cell. ExcelJS's own
// translation shifts anything that looks like a cell reference, even inside
// quoted text ("DS2" became "DS3"), so the first cell's formula is used as is.
// That is right for HYPERLINK("...", "...") formulas, which hold only text.
const formulaOf = (cell) => {
  const value = cell.value;
  if (value.formula) return value.formula;
  const master = cell.worksheet.getCell(value.sharedFormula).value;
  return (master && master.formula) || "";
};

// Excel keeps the part of a link after "#" in a separate attribute
// (location) that ExcelJS drops, so read those from the sheet's XML.
const readLinkFragments = async (filePath, tabName) => {
  const JSZip = require("jszip");
  const fs = require("fs");
  const zip = await JSZip.loadAsync(fs.readFileSync(filePath));
  const workbookXml = await zip.file("xl/workbook.xml").async("string");
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  const unescape = (t) =>
    t.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">").replace(/&amp;/g, "&");

  let relId = null;
  for (const m of workbookXml.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]*)"/.exec(m[0]);
    const id = /\br:id="([^"]*)"/.exec(m[0]);
    if (name && id && unescape(name[1]) === tabName) relId = id[1];
  }
  if (!relId) return new Map();
  let target = null;
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]*)"/.exec(m[0]);
    const t = /\bTarget="([^"]*)"/.exec(m[0]);
    if (id && t && id[1] === relId) target = t[1];
  }
  if (!target) return new Map();
  const sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const file = zip.file(sheetPath);
  if (!file) return new Map();

  const fragments = new Map();
  const sheetXml = await file.async("string");
  for (const m of sheetXml.matchAll(/<hyperlink\b[^>]*>/g)) {
    const ref = /\bref="([^"]*)"/.exec(m[0]);
    const location = /\blocation="([^"]*)"/.exec(m[0]);
    if (ref && location && /\br:id=/.test(m[0])) {
      fragments.set(ref[1], unescape(location[1]));
    }
  }
  return fragments;
};

const toApiCell = (cell, fragments = new Map()) => {
  const value = cell.value;
  if (value === null || value === undefined) return {};

  // Formulas, including shared ones.
  if (typeof value === "object" && ("formula" in value || "sharedFormula" in value)) {
    const formula = formulaOf(cell);
    const text = plainText(value.result);
    return {
      userEnteredValue: { formulaValue: `=${formula}` },
      formattedValue: text,
      ...(cell.hyperlink ? { hyperlink: cell.hyperlink } : {}),
    };
  }

  // Text with a link on it.
  if (typeof value === "object" && "hyperlink" in value) {
    const text = plainText(value.text);
    const fragment = fragments.get(cell.address);
    const link =
      fragment && !String(value.hyperlink).includes("#")
        ? `${value.hyperlink}#${fragment}`
        : value.hyperlink;
    return {
      hyperlink: link,
      userEnteredValue: { stringValue: text },
      formattedValue: text,
    };
  }

  if (typeof value === "number") {
    return { userEnteredValue: { numberValue: value }, formattedValue: String(value) };
  }

  const text = plainText(value);
  return { userEnteredValue: { stringValue: text }, formattedValue: text };
};

// rowData[i] is sheet row i + 1, as with the Sheets API.
const readXlsxTab = async (filePath, tabName, { columns = 13 } = {}) => {
  const ExcelJS = require("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.getWorksheet(tabName);
  if (!sheet) {
    const names = workbook.worksheets.map((ws) => ws.name).join(", ");
    throw new Error(`No tab named "${tabName}" in ${filePath}. Tabs: ${names}`);
  }

  const fragments = await readLinkFragments(filePath, tabName);
  const rowData = [];
  for (let r = 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    const values = [];
    for (let c = 1; c <= columns; c += 1) {
      values.push(toApiCell(row.getCell(c), fragments));
    }
    rowData.push({ values });
  }
  return rowData;
};

module.exports = { readXlsxTab, toApiCell };
