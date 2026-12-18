// Turns the two Google Sheet tabs into rows for the labs table.
// Pure functions: no network or database access, so they can be tested.

const HOSTING_COLUMNS = {
  // Positions the app itself wrote in "Phase-III-Hosting info" (addAnalytics).
  institute: 1,
  labName: 2, // =HYPERLINK(repo URL, lab name)
  phase: 3,
  hostedUrl: 4, // =HYPERLINK(hosted lab URL, "Hosted")
  remarks: 5,
  experimentCount: 6,
  hostingRequestDate: 7,
  hostingDate: 8,
  currentTag: 9,
  previousTag: 10,
  hostingRequest: 11, // =HYPERLINK(request URL, "Link")
  requester: 12,
  status: 13,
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

  return { link: link.trim(), text: String(text).trim() };
};

const repoNameFromUrl = (url) =>
  (url || "")
    .trim()
    .replace(/\.git$/, "")
    .replace(/\/+$/, "")
    .split("/")
    .pop();

const pad = (n) => String(n).padStart(2, "0");

const validDate = (year, month, day) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

// Dates in the sheet are mostly month/day/year (how the app wrote them).
// A first number above 12 can only be a day, so day/month/year is accepted
// too. Anything else returns null and is reported.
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
  let [first, second, year] = match.slice(1).map(Number);
  let month = first;
  let day = second;
  if (first > 12 && second <= 12) {
    month = second;
    day = first;
  }
  return validDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
};

// "GA4 Lab List": No., college, lab (hyperlink), discipline, repo, descriptor.
// A blank college means "same as the row above".
const parseLabList = (rowData) => {
  const labs = [];
  const problems = [];
  const seen = new Map();
  let institute = "";

  (rowData || []).forEach((row, index) => {
    const values = row && row.values;
    const sheetRow = index + 1;
    if (!values || values.length < 6) return;

    const college = cellLinkAndText(values[1]).text;
    if (college === "College Name") return; // header

    if (college) institute = college;
    const lab = cellLinkAndText(values[2]);
    if (!lab.text && !lab.link) return; // empty row

    const repo = cellLinkAndText(values[4]);
    const descriptor = cellLinkAndText(values[5]);
    const repoName = repoNameFromUrl(repo.link);

    if (!institute) {
      problems.push({ sheet: "lab list", row: sheetRow, issue: "no institute" });
    }
    if (!repoName) {
      problems.push({
        sheet: "lab list",
        row: sheetRow,
        lab: lab.text,
        issue: "no repository link",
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
      repoUrl: repo.link.replace(/\.git$/, "").replace(/\/+$/, ""),
      institute,
      labName: lab.text || repoName,
      labUrl: lab.link || null,
      discipline: cellLinkAndText(values[3]).text || null,
      descriptorUrl: descriptor.link || null,
      sheetRowNumber: sheetRow,
    });
  });

  return { labs, problems };
};

// "Phase-III-Hosting info": one row per hosting, oldest first. The last row
// for each repo is its current live version.
const parseHostingRows = (rowData, { firstDataRow = 2 } = {}) => {
  const latest = new Map();
  const problems = [];

  (rowData || []).forEach((row, index) => {
    if (index < firstDataRow) return;
    const values = row && row.values;
    const sheetRow = index + 1;
    if (!values) return;
    const cell = (name) => cellLinkAndText(values[HOSTING_COLUMNS[name]]);

    const lab = cell("labName");
    if (!lab.text && !lab.link) return;
    const repoName = repoNameFromUrl(lab.link);
    if (!repoName || !/github\.com/i.test(lab.link)) {
      problems.push({
        sheet: "hosting info",
        row: sheetRow,
        lab: lab.text,
        issue: "lab name is not linked to a GitHub repository",
      });
      return;
    }

    const requestDateText = cell("hostingRequestDate").text;
    const hostingDateText = cell("hostingDate").text;
    const hostingRequestDate = parseSheetDate(requestDateText);
    const hostedOn = parseSheetDate(hostingDateText);
    if (requestDateText && !hostingRequestDate) {
      problems.push({
        sheet: "hosting info",
        row: sheetRow,
        repo: repoName,
        issue: `unreadable request date "${requestDateText}"`,
      });
    }
    if (!hostedOn) {
      problems.push({
        sheet: "hosting info",
        row: sheetRow,
        repo: repoName,
        issue: `unreadable hosting date "${hostingDateText}"`,
      });
    }

    const count = parseInt(cell("experimentCount").text, 10);
    const status = cell("status").text;
    latest.set(repoName.toLowerCase(), {
      repoName,
      repoUrl: lab.link.replace(/\.git$/, "").replace(/\/+$/, ""),
      institute: cell("institute").text || null,
      labName: lab.text || repoName,
      phase: cell("phase").text || null,
      labUrl: cell("hostedUrl").link || null,
      remarks: cell("remarks").text || null,
      experimentCount: Number.isFinite(count) ? count : null,
      hostingRequestDate,
      hostedOn,
      liveTag: cell("currentTag").text || null,
      previousTag: cell("previousTag").text || null,
      hostingRequestUrl: cell("hostingRequest").link || null,
      hostingRequester: cell("requester").text || null,
      status: status || null,
      sheetRow,
    });
  });

  return { latest, problems };
};

// Joins the two tabs into one row per lab. Hosted labs missing from the lab
// list are added from their hosting row and reported.
const mergeForImport = (labs, latestHosting) => {
  const problems = [];
  const rows = labs.map((lab) => {
    const hosting = latestHosting.get(lab.repoName.toLowerCase());
    return hosting ? { ...lab, ...pickHosting(hosting), phase: hosting.phase } : lab;
  });

  const listed = new Set(labs.map((lab) => lab.repoName.toLowerCase()));
  for (const [key, hosting] of latestHosting) {
    if (listed.has(key)) continue;
    problems.push({
      sheet: "hosting info",
      row: hosting.sheetRow,
      repo: hosting.repoName,
      issue: "hosted but missing from the lab list; added from its hosting row",
    });
    rows.push({
      repoName: hosting.repoName,
      repoUrl: hosting.repoUrl,
      institute: hosting.institute || "",
      labName: hosting.labName,
      labUrl: hosting.labUrl,
      discipline: null,
      descriptorUrl: null,
      sheetRowNumber: null,
      phase: hosting.phase,
      ...pickHosting(hosting),
    });
  }
  return { rows, problems };
};

const pickHosting = (h) => ({
  labUrl: h.labUrl,
  remarks: h.remarks,
  experimentCount: h.experimentCount,
  hostingRequestDate: h.hostingRequestDate,
  hostedOn: h.hostedOn,
  liveTag: h.liveTag,
  previousTag: h.previousTag,
  hostingRequestUrl: h.hostingRequestUrl,
  hostingRequester: h.hostingRequester,
  hostingStatus: h.status,
});

// Writes all rows in one transaction; reruns update rather than duplicate.
const writeImport = async (client, rows) => {
  await client.query("begin");
  try {
    for (const r of rows) {
      await client.query(
        `insert into labs (repo_name, repo_url, institute, lab_name, lab_url,
           discipline, descriptor_url, phase, sheet_row_number, live_tag,
           previous_tag, hosted_on, hosting_request_url, hosting_requester,
           hosting_request_date, remarks, experiment_count, hosting_status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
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
        [
          r.repoName, r.repoUrl, r.institute || "", r.labName, r.labUrl || null,
          r.discipline || null, r.descriptorUrl || null, r.phase || null,
          r.sheetRowNumber || null, r.liveTag || null, r.previousTag || null,
          r.hostedOn || null, r.hostingRequestUrl || null,
          r.hostingRequester || null, r.hostingRequestDate || null,
          r.remarks || null,
          Number.isFinite(r.experimentCount) ? r.experimentCount : null,
          r.hostingStatus || null,
        ]
      );
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
};

module.exports = {
  HOSTING_COLUMNS,
  cellLinkAndText,
  repoNameFromUrl,
  parseSheetDate,
  parseLabList,
  parseHostingRows,
  mergeForImport,
  writeImport,
};
