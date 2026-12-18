// One-time import from the Google Sheet into Supabase.
//
//   npm run import:sheets -- --dry-run         read and report, write nothing
//   npm run import:sheets                      read, report and write
//   npm run import:sheets -- --check-github    also compare tags with GitHub
//                                              (needs GITHUB_TOKEN)
//
// Needs the existing backend/secrets/spreadsheet.js and
// backend/secrets/service-account-secret.json (or GOOGLE_APPLICATION_CREDENTIALS),
// and MIGRATION_DATABASE_URL or DATABASE_URL unless --dry-run.
// Writes the report to backend/import-report.json. Safe to run again.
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

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const checkGithub = args.has("--check-github");

const readTab = async (sheets, spreadsheetId, range) => {
  const response = await sheets.spreadsheets.get({
    spreadsheetId,
    ranges: range,
    fields:
      "sheets(data(rowData(values(hyperlink,userEnteredValue,formattedValue))))",
  });
  const data = response.data.sheets?.[0]?.data?.[0];
  return (data && data.rowData) || [];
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
  const { google } = require("googleapis");
  const {
    SPREADSHEET_ID,
    SPREADSHEET_RANGE,
    SPREADSHEET_HOSTING_RANGE,
  } = require("../secrets/spreadsheet");

  const auth = new google.auth.GoogleAuth({
    keyFile:
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      path.join(__dirname, "..", "secrets", "service-account-secret.json"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  const sheets = google.sheets({ version: "v4", auth: await auth.getClient() });

  console.log("Reading the lab list...");
  const labRows = await readTab(sheets, SPREADSHEET_ID, SPREADSHEET_RANGE);
  console.log("Reading the hosting info...");
  const hostingRows = await readTab(sheets, SPREADSHEET_ID, SPREADSHEET_HOSTING_RANGE);

  const labList = parseLabList(labRows);
  const hosting = parseHostingRows(hostingRows);
  const merged = mergeForImport(labList.labs, hosting.latest);

  const report = {
    createdAt: new Date().toISOString(),
    dryRun,
    hostingHeaderAsRead: Object.fromEntries(
      Object.entries(HOSTING_COLUMNS).map(([name, index]) => [
        name,
        cellLinkAndText(hostingRows[0]?.values?.[index]).text,
      ])
    ),
    counts: {
      labsInLabList: labList.labs.length,
      labsWithHostingInfo: hosting.latest.size,
      rowsToWrite: merged.rows.length,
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
    await writeImport(client, merged.rows);
    const { rows } = await client.query(
      "select count(*)::int as labs, count(hosted_on)::int as hosted from labs"
    );
    console.log(`Written. Database now has ${rows[0].labs} labs, ${rows[0].hosted} hosted.`);
  } finally {
    client.release();
    await pool.end();
  }
};

main().catch((error) => {
  console.error("Import failed:", error.message);
  process.exit(1);
});
