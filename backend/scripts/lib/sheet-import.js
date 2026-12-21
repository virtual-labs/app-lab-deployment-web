// Turns the two Google Sheet tabs into rows for the labs and hostings tables.
// Pure functions apart from writeImport, so they can be tested.
//
// "GA4 Lab List" (one row per lab), headings in row 2:
//   A No. | B College Name | C Lab Name (link: hosted lab) | D Discipline Name
//   E Repo (link: GitHub repo) | F Lab Descriptor Link | G Phase No
//   H No of Experiments | I S3/EC2 | J Linked in Vlabs.co.in (I and J not used)
//
// "AWS Hosted Labs" (one row per hosting, oldest first), headings in row 1:
//   A Institute Name | B Lab Name (link: GitHub repo) | C Phase
//   D Hosted URL (link) | E Remarks | F No.of Experiment
//   G Hosting request date | H Hosting Date | I Current Tag | J Previous Tag
//   K Link to Hosting Request (link) | L Requester | M Status

const LAB_LIST_COLUMNS = {
  institute: 1,
  labName: 2,
  discipline: 3,
  repo: 4,
  descriptor: 5,
  phase: 6,
  experimentCount: 7,
};

const HOSTING_COLUMNS = {
  institute: 0,
  labName: 1,
  phase: 2,
  hostedUrl: 3,
  remarks: 4,
  experimentCount: 5,
  hostingRequestDate: 6,
  hostingDate: 7,
  currentTag: 8,
  previousTag: 9,
  hostingRequest: 10,
  requester: 11,
  status: 12,
};

const HYPERLINK = /^=\s*HYPERLINK\(\s*"([^"]*)"\s*[,;]\s*"([^"]*)"\s*\)\s*$/i;

// A Sheets API cell ({ hyperlink, userEnteredValue, formattedValue }) to
// { link, text }.
const cellLinkAndText = (cell) => {
  if (!cell) return { link: "", text: "" };
  const entered = cell.userEnteredValue || {};
  let link = cell.hyperlink || "";
  let text = "";

  if (typeof entered.formulaValue === "string") {
    const match = entered.formulaValue.trim().match(HYPERLINK);
    if (match) {
      link = link || match[1];
      text = match[2];
    } else {
      text = cell.formattedValue || "";
    }
  } else if (typeof entered.stringValue === "string") {
    text = entered.stringValue;
  } else if (entered.numberValue !== undefined) {
    text = cell.formattedValue || String(entered.numberValue);
  } else if (cell.formattedValue) {
    text = cell.formattedValue;
  }

  return { link: String(link).trim(), text: String(text).trim() };
};

const cleanRepoUrl = (url) =>
  (url || "").trim().replace(/\.git$/, "").replace(/\/+$/, "");

const repoNameFromUrl = (url) => cleanRepoUrl(url).split("/").pop();

const isGithubRepoLink = (url) =>
  /^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/i.test((url || "").trim());

const pad = (n) => String(n).padStart(2, "0");

const validDate = (year, month, day) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

// Dates in the sheet are month/day/year. A first number above 12 can only be
// a day, so day/month/year is accepted too. Anything else returns null and
// is reported.
const parseSheetDate = (text) => {
  if (!text) return null;
  const value = String(text).trim();

  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    const [year, month, day] = match.slice(1).map(Number);
    return validDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
  }

  match = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!match) return null;
  const [first, second, year] = match.slice(1).map(Number);
  let month = first;
  let day = second;
  if (first > 12 && second <= 12) {
    month = second;
    day = first;
  }
  return validDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
};

const toCount = (text) => {
  const n = parseInt(String(text || "").trim(), 10);
  return Number.isFinite(n) ? n : null;
};

// "GA4 Lab List". Row 1 is the title and row 2 the headings, so data starts
// on row 3. A blank college means "same as the row above".
const parseLabList = (rowData, { firstDataRow = 2 } = {}) => {
  const labs = [];
  const problems = [];
  const seen = new Map();
  let institute = "";

  (rowData || []).forEach((row, index) => {
    if (index < firstDataRow) return;
    const values = row && row.values;
    const sheetRow = index + 1;
    if (!values || values.length < 6) return;
    const cell = (name) => cellLinkAndText(values[LAB_LIST_COLUMNS[name]]);

    const college = cell("institute").text;
    if (college === "College Name") return; // heading row

    if (college) institute = college;
    const lab = cell("labName");
    if (!lab.text && !lab.link) return; // empty or title row

    const repo = cell("repo");
    const repoName = isGithubRepoLink(repo.link) ? repoNameFromUrl(repo.link) : "";

    if (!institute) {
      problems.push({ sheet: "lab list", row: sheetRow, lab: lab.text, issue: "no institute" });
    }
    if (!repoName) {
      problems.push({
        sheet: "lab list",
        row: sheetRow,
        lab: lab.text,
        issue: "no GitHub repository link; lab skipped",
      });
      return;
    }
    const key = repoName.toLowerCase();
    if (seen.has(key)) {
      problems.push({
        sheet: "lab list",
        row: sheetRow,
        repo: repoName,
        issue: `duplicate of row ${seen.get(key)}; first row kept`,
      });
      return;
    }
    seen.set(key, sheetRow);

    labs.push({
      repoName,
      repoUrl: cleanRepoUrl(repo.link),
      institute,
      labName: lab.text || repoName,
      labUrl: lab.link || null,
      discipline: cell("discipline").text || null,
      descriptorUrl: cell("descriptor").link || null,
      phase: cell("phase").text || null,
      experimentCount: toCount(cell("experimentCount").text),
      sheetRowNumber: sheetRow,
    });
  });

  return { labs, problems };
};

// "AWS Hosted Labs": every row is one hosting. Returns them all (history).
const parseHostingRows = (rowData, { firstDataRow = 1 } = {}) => {
  const history = [];
  const problems = [];

  (rowData || []).forEach((row, index) => {
    if (index < firstDataRow) return;
    const values = row && row.values;
    const sheetRow = index + 1;
    if (!values) return;
    const cell = (name) => cellLinkAndText(values[HOSTING_COLUMNS[name]]);

    const lab = cell("labName");
    if (!lab.text && !lab.link) return; // empty row
    if (lab.text === "Lab Name") return; // repeated heading

    const repoName = isGithubRepoLink(lab.link) ? repoNameFromUrl(lab.link) : null;
    if (!repoName) {
      problems.push({
        sheet: "hosting",
        row: sheetRow,
        lab: lab.text,
        issue: "lab name not linked to a GitHub repo; matched by name if possible",
      });
    }

    const requestDateText = cell("hostingRequestDate").text;
    const hostingDateText = cell("hostingDate").text;
    const hostingRequestDate = parseSheetDate(requestDateText);
    const hostedOn = parseSheetDate(hostingDateText);
    if (requestDateText && !hostingRequestDate) {
      problems.push({
        sheet: "hosting",
        row: sheetRow,
        lab: lab.text,
        issue: `unreadable request date "${requestDateText}"`,
      });
    }
    if (!hostedOn) {
      problems.push({
        sheet: "hosting",
        row: sheetRow,
        lab: lab.text,
        issue: `unreadable hosting date "${hostingDateText}"`,
      });
    }

    history.push({
      sheetRow,
      repoName,
      repoUrl: repoName ? cleanRepoUrl(lab.link) : null,
      institute: cell("institute").text || null,
      labName: lab.text || repoName,
      phase: cell("phase").text || null,
      hostedUrl: cell("hostedUrl").link || null,
      remarks: cell("remarks").text || null,
      experimentCount: toCount(cell("experimentCount").text),
      hostingRequestDate,
      hostedOn,
      currentTag: cell("currentTag").text || null,
      previousTag: cell("previousTag").text || null,
      hostingRequestUrl: cell("hostingRequest").link || null,
      requester: cell("requester").text || null,
      status: cell("status").text || null,
    });
  });

  return { history, problems };
};

// The latest hosting per repo: newest hosting date, and the lower row when
// two share a date (rows are added oldest first).
const latestByRepo = (history) => {
  const latest = new Map();
  for (const h of history) {
    if (!h.repoName) continue;
    const key = h.repoName.toLowerCase();
    const current = latest.get(key);
    if (
      !current ||
      (h.hostedOn || "") > (current.hostedOn || "") ||
      ((h.hostedOn || "") === (current.hostedOn || "") && h.sheetRow > current.sheetRow)
    ) {
      latest.set(key, h);
    }
  }
  return latest;
};

// Joins the two tabs: one row per lab in the lab list (with its live version
// from its latest hosting) plus the hosting history of those labs. The lab
// list decides which labs exist: hosting rows for any other repo (test labs,
// for example) are left out and reported.
const mergeForImport = (labs, history) => {
  const problems = [];

  // Hosting rows without a repo link: match by lab name if exactly one lab
  // in the lab list has that name.
  const byName = new Map();
  for (const lab of labs) {
    const key = lab.labName.toLowerCase().trim();
    byName.set(key, byName.has(key) ? null : lab);
  }
  const listed = new Set(labs.map((lab) => lab.repoName.toLowerCase()));

  const skipped = new Map();
  const linkedHistory = [];
  for (const h of history) {
    let row = h;
    if (!row.repoName) {
      const match = byName.get((row.labName || "").toLowerCase().trim());
      if (!match) {
        problems.push({
          sheet: "hosting",
          row: row.sheetRow,
          lab: row.labName,
          issue: "could not be matched to a lab in the lab list; skipped",
        });
        continue;
      }
      row = { ...row, repoName: match.repoName, repoUrl: match.repoUrl };
    }
    const key = row.repoName.toLowerCase();
    if (!listed.has(key)) {
      const entry = skipped.get(key) || { repo: row.repoName, rows: [] };
      entry.rows.push(row.sheetRow);
      skipped.set(key, entry);
      continue;
    }
    linkedHistory.push(row);
  }

  for (const { repo, rows } of skipped.values()) {
    problems.push({
      sheet: "hosting",
      repo,
      rows,
      issue: `not in the lab list; ${rows.length} hosting row(s) skipped`,
    });
  }

  const latest = latestByRepo(linkedHistory);
  const rows = labs.map((lab) => {
    const h = latest.get(lab.repoName.toLowerCase());
    return h ? { ...lab, ...liveFrom(h, lab) } : lab;
  });

  return { rows, history: linkedHistory, problems };
};

const liveFrom = (h, lab) => ({
  labUrl: h.hostedUrl || lab.labUrl || null,
  phase: lab.phase || h.phase,
  experimentCount:
    lab.experimentCount !== null && lab.experimentCount !== undefined
      ? lab.experimentCount
      : h.experimentCount,
  remarks: h.remarks,
  hostingRequestDate: h.hostingRequestDate,
  hostedOn: h.hostedOn,
  liveTag: h.currentTag,
  previousTag: h.previousTag,
  hostingRequestUrl: h.hostingRequestUrl,
  hostingRequester: h.requester,
  hostingStatus: h.status,
});

// Writes labs and the full history in one transaction. Reruns update labs
// and replace the imported history; hostings recorded by the app are kept.
const writeImport = async (client, { rows, history }) => {
  await client.query("begin");
  try {
    await client.query(
      `insert into labs (repo_name, repo_url, institute, lab_name, lab_url,
         discipline, descriptor_url, phase, sheet_row_number, live_tag,
         previous_tag, hosted_on, hosting_request_url, hosting_requester,
         hosting_request_date, remarks, experiment_count, hosting_status)
       select x."repoName", x."repoUrl", coalesce(x.institute, ''), x."labName",
              x."labUrl", x.discipline, x."descriptorUrl", x.phase,
              x."sheetRowNumber", x."liveTag", x."previousTag", x."hostedOn",
              x."hostingRequestUrl", x."hostingRequester",
              x."hostingRequestDate", x.remarks, x."experimentCount",
              x."hostingStatus"
         from json_to_recordset($1::json) as x(
           "repoName" text, "repoUrl" text, institute text, "labName" text,
           "labUrl" text, discipline text, "descriptorUrl" text, phase text,
           "sheetRowNumber" int, "liveTag" text, "previousTag" text,
           "hostedOn" date, "hostingRequestUrl" text, "hostingRequester" text,
           "hostingRequestDate" date, remarks text, "experimentCount" int,
           "hostingStatus" text)
       on conflict (repo_name) do update set
         repo_url = excluded.repo_url, institute = excluded.institute,
         lab_name = excluded.lab_name, lab_url = excluded.lab_url,
         discipline = coalesce(excluded.discipline, labs.discipline),
         descriptor_url = coalesce(excluded.descriptor_url, labs.descriptor_url),
         phase = excluded.phase, sheet_row_number = excluded.sheet_row_number,
         live_tag = excluded.live_tag, previous_tag = excluded.previous_tag,
         hosted_on = excluded.hosted_on,
         hosting_request_url = excluded.hosting_request_url,
         hosting_requester = excluded.hosting_requester,
         hosting_request_date = excluded.hosting_request_date,
         remarks = excluded.remarks,
         experiment_count = excluded.experiment_count,
         hosting_status = excluded.hosting_status,
         updated_at = now()`,
      [JSON.stringify(rows)]
    );

    await client.query("delete from hostings where source = 'sheet'");
    await client.query(
      `insert into hostings (lab_id, repo_name, institute, lab_name, phase,
         hosted_url, remarks, experiment_count, hosting_request_date,
         hosted_on, current_tag, previous_tag, hosting_request_url,
         requester, status, source, sheet_row)
       select l.id, x."repoName", x.institute, x."labName", x.phase,
              x."hostedUrl", x.remarks, x."experimentCount",
              x."hostingRequestDate", x."hostedOn", x."currentTag",
              x."previousTag", x."hostingRequestUrl", x.requester, x.status,
              'sheet', x."sheetRow"
         from json_to_recordset($1::json) as x(
           "repoName" text, institute text, "labName" text, phase text,
           "hostedUrl" text, remarks text, "experimentCount" int,
           "hostingRequestDate" date, "hostedOn" date, "currentTag" text,
           "previousTag" text, "hostingRequestUrl" text, requester text,
           status text, "sheetRow" int)
         left join labs l on lower(l.repo_name) = lower(x."repoName")
        order by x."sheetRow"`,
      [JSON.stringify(history)]
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
};

module.exports = {
  LAB_LIST_COLUMNS,
  HOSTING_COLUMNS,
  cellLinkAndText,
  repoNameFromUrl,
  parseSheetDate,
  parseLabList,
  parseHostingRows,
  latestByRepo,
  mergeForImport,
  writeImport,
};
