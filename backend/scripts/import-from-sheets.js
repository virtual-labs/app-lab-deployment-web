// One-time import of the lab list and the full hosting history into Supabase.
//
// Two ways to read the data (both give the same result):
//
//   From a downloaded Excel file (no Google setup needed). In Google Sheets:
//   File > Download > Microsoft Excel (.xlsx). Then:
//     npm run import:sheets -- --xlsx "C:\path\to\file.xlsx" --dry-run
//     npm run import:sheets -- --xlsx "C:\path\to\file.xlsx"
//
//   Straight from Google Sheets (needs a service account key in
//   backend/secrets/service-account-secret.json or
//   GOOGLE_APPLICATION_CREDENTIALS, with the sheet shared to it):
//     npm run import:sheets -- --dry-run
//
// Options:
//   --dry-run        read and report, write nothing
//   --check-github   also compare live tags with GitHub (needs GITHUB_TOKEN)
//
// Tabs and ranges (defaults match the current sheet; override in .env):
//   SPREADSHEET_ID, SPREADSHEET_RANGE (GA4 Lab List!A1:J),
//   SPREADSHEET_HOSTING_RANGE (AWS Hosted Labs!A1:M)
//
// Needs MIGRATION_DATABASE_URL or DATABASE_URL unless --dry-run. Writes the
// report to backend/import-report.json. Safe to run again: labs are updated,
// imported history is replaced, hostings recorded by the app are kept.
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const {
  HOSTING_COLUMNS,
  cellLinkAndText,
  parseLabList,
  parseHostingRows,
  mergeForImport,
  writeImport,
} = require("./lib/sheet-import");

const argv = process.argv.slice(2);
const args = new Set(argv);
const dryRun = args.has("--dry-run");
const checkGithub = args.has("--check-github");
const xlsxIndex = argv.indexOf("--xlsx");
const xlsxPath = xlsxIndex >= 0 ? argv[xlsxIndex + 1] : null;
if (xlsxIndex >= 0 && (!xlsxPath || xlsxPath.startsWith("--"))) {
  console.error('--xlsx needs a file path, e.g. --xlsx "C:\\Downloads\\labs.xlsx"');
  process.exit(1);
}

const settings = () => {
  let fromFile = {};
  try {
    fromFile = require("../secrets/spreadsheet");
  } catch (error) {
    // Optional: the defaults and .env cover it.
  }
  return {
    spreadsheetId:
      process.env.SPREADSHEET_ID ||
      fromFile.SPREADSHEET_ID ||
      "10tUdkFSpBHHuoHr0nGh7rjdfNOSH6xWLPeKNdn-gOlg",
    labRange:
      process.env.SPREADSHEET_RANGE || "GA4 Lab List!A1:J",
    hostingRange:
      process.env.SPREADSHEET_HOSTING_RANGE || "AWS Hosted Labs!A1:M",
  };
};

const tabOf = (range) => range.split("!")[0].replace(/^'|'$/g, "");

const readFromGoogle = async ({ spreadsheetId, labRange, hostingRange }) => {
  const { google } = require("googleapis");
  const auth = new google.auth.GoogleAuth({
    keyFile:
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      path.join(__dirname, "..", "secrets", "service-account-secret.json"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  const sheets = google.sheets({ version: "v4", auth: await auth.getClient() });
  const readTab = async (range) => {
    const response = await sheets.spreadsheets.get({
      spreadsheetId,
      ranges: range,
      fields:
        "sheets(data(rowData(values(hyperlink,userEnteredValue,formattedValue))))",
    });
    const data = response.data.sheets?.[0]?.data?.[0];
    return (data && data.rowData) || [];
  };
  return { labRows: await readTab(labRange), hostingRows: await readTab(hostingRange) };
};

const readFromXlsx = async (file, { labRange, hostingRange }) => {
  const { readXlsxTab } = require("./lib/xlsx-rows");
  return {
    labRows: await readXlsxTab(file, tabOf(labRange), { columns: 10 }),
    hostingRows: await readXlsxTab(file, tabOf(hostingRange), { columns: 13 }),
  };
};

const compareWithGithub = async (rows) => {
  const { Octokit } = require("@octokit/rest");
  const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
  const owner = process.env.GITHUB_OWNER || "virtual-labs";
  const mismatches = [];
  for (const row of rows.filter((r) => r.liveTag)) {
    try {
      const { data } = await octokit.repos.listTags({
        owner,
        repo: row.repoName,
        per_page: 1,
      });
      const githubTag = data[0] ? data[0].name : "";
      if (githubTag !== row.liveTag) {
        mismatches.push({ repo: row.repoName, sheet: row.liveTag, github: githubTag });
      }
    } catch (error) {
      mismatches.push({ repo: row.repoName, sheet: row.liveTag, github: `error: ${error.status || error.message}` });
    }
  }
  return mismatches;
};

const main = async () => {
  const config = settings();
  let source;
  if (xlsxPath) {
    if (!fs.existsSync(xlsxPath)) throw new Error(`File not found: ${xlsxPath}`);
    console.log(`Reading ${path.basename(xlsxPath)}...`);
    source = await readFromXlsx(xlsxPath, config);
  } else {
    console.log("Reading the Google Sheet...");
    source = await readFromGoogle(config);
  }
  const { labRows, hostingRows } = source;

  const labList = parseLabList(labRows);
  const hosting = parseHostingRows(hostingRows);
  const merged = mergeForImport(labList.labs, hosting.history);

  const report = {
    createdAt: new Date().toISOString(),
    source: xlsxPath ? `xlsx: ${path.basename(xlsxPath)}` : `google: ${config.spreadsheetId}`,
    dryRun,
    hostingHeaderAsRead: Object.fromEntries(
      Object.entries(HOSTING_COLUMNS).map(([name, index]) => [
        name,
        cellLinkAndText(hostingRows[0]?.values?.[index]).text,
      ])
    ),
    counts: {
      labsInLabList: labList.labs.length,
      hostingRows: hosting.history.length,
      hostingRowsWithoutLab: merged.history.filter((h) => !h.repoName).length,
      labsToWrite: merged.rows.length,
      labsHosted: merged.rows.filter((r) => r.hostedOn).length,
      problems:
        labList.problems.length + hosting.problems.length + merged.problems.length,
    },
    problems: [...labList.problems, ...hosting.problems, ...merged.problems],
  };

  if (checkGithub) {
    if (!process.env.GITHUB_TOKEN) throw new Error("--check-github needs GITHUB_TOKEN");
    console.log("Comparing live tags with GitHub...");
    report.tagMismatches = await compareWithGithub(merged.rows);
  }

  const reportPath = path.join(__dirname, "..", "import-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log("Hosting columns as read (check these match):", report.hostingHeaderAsRead);
  console.log("Counts:", report.counts);
  for (const problem of report.problems.slice(0, 20)) console.log("  -", JSON.stringify(problem));
  if (report.problems.length > 20) console.log(`  ... and ${report.problems.length - 20} more`);
  if (report.tagMismatches) console.log("Tag mismatches:", report.tagMismatches.length);
  console.log(`Full report: ${reportPath}`);

  if (dryRun) {
    console.log("Dry run: nothing written.");
    return;
  }

  const { createPool } = require("../db/pool");
  const pool = createPool(
    process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
    { max: 1 }
  );
  const client = await pool.connect();
  try {
    await writeImport(client, merged);
    const { rows } = await client.query(
      `select (select count(*)::int from labs) as labs,
              (select count(hosted_on)::int from labs) as hosted,
              (select count(*)::int from hostings) as hostings`
    );
    console.log(
      `Written. Database now has ${rows[0].labs} labs (${rows[0].hosted} hosted) and ${rows[0].hostings} hosting records.`
    );
  } finally {
    client.release();
    await pool.end();
  }
};

main().catch((error) => {
  console.error("Import failed:", error.message);
  process.exit(1);
});
