import React from "react";
import DataTable from "react-data-table-component";
import { Link } from "react-router-dom";
import axios from "axios";
import { phaseLabel } from "../../utils/phases";
import { SEARCH_API } from "../../utils/config_data";
import { useCurrentUser } from "../../utils/useCurrentUser";

// The Dashboard's "All labs" tab: the hosted labs that match the filters
// (set above the tabs), with a link to each lab's experiments, the Reported
// date (editable by Admins and Reporters) and a CSV download of what is shown.

const csvCell = (value) => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const downloadCsv = (rows) => {
  const header = ["S. No", "Lab", "Institute", "Domain", "Phase", "Experiments", "First hosted", "Last updated", "Reported date", "Current version", "Times hosted", "Lab URL", "Repository"];
  const lines = rows.map((l, i) =>
    [i + 1, l.labName, l.institute, l.domain, phaseLabel(l.phase), l.experiments, l.firstHosted, l.lastUpdated, l.reportedOn, l.liveTag, l.timesHosted, l.labUrl, l.repoUrl]
      .map(csvCell)
      .join(",")
  );
  const blob = new Blob(["\uFEFF" + [header.join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `virtual-labs-hosted-labs-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// Today in the user's own time, as YYYY-MM-DD (the latest date allowed).
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// One lab's Reported date: shown to everyone, editable by Admins and Reporters.
function ReportedDateCell({ lab, canEdit, formatDate, onSaved }) {
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(lab.reportedOn || "");
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState("");

  const save = async (next) => {
    setBusy(true);
    setProblem("");
    try {
      const response = await axios.patch(`${SEARCH_API}/dashboard/reported-date`, {
        repoName: lab.repoName,
        reportedOn: next || null,
      });
      onSaved(lab.repoName, { reportedOn: response.data.reportedOn });
      setEditing(false);
    } catch (error) {
      setProblem((error.response && error.response.data && error.response.data.msg) || "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <span className="reported-cell">
        {lab.reportedOn ? formatDate(lab.reportedOn) : <span className="text-gray-400">Not set</span>}
        {canEdit && (
          <button
            type="button"
            className="reported-edit"
            onClick={() => {
              setValue(lab.reportedOn || "");
              setProblem("");
              setEditing(true);
            }}
            title={`Edit the reported date of ${lab.labName}`}
            aria-label={`Edit the reported date of ${lab.labName}`}
          >
            ✎
          </button>
        )}
      </span>
    );
  }

  return (
    <span className="reported-form">
      <input
        type="date"
        className="filter-input reported-input"
        value={value}
        max={today()}
        onChange={(e) => setValue(e.target.value)}
        disabled={busy}
        aria-label={`Reported date of ${lab.labName}`}
        autoFocus
      />
      <span className="reported-actions">
        <button type="button" className="link-button" onClick={() => save(value)} disabled={busy || !value}>
          {busy ? "Saving…" : "Save"}
        </button>
        {lab.reportedOn && (
          <button type="button" className="link-button" onClick={() => save(null)} disabled={busy}>
            Clear
          </button>
        )}
        <button type="button" className="link-button" onClick={() => setEditing(false)} disabled={busy}>
          Cancel
        </button>
      </span>
      {problem && <span className="repo-bad">{problem}</span>}
    </span>
  );
}

function DashboardLabs({ labs, rows: shown, filtered, formatDate, onLabChanged, publicView = false }) {
  const { canEditReportedDate } = useCurrentUser();
  const rows = React.useMemo(() => shown.map((l, i) => ({ ...l, serial: i + 1 })), [shown]);

  const experiments = rows.reduce((s, l) => s + (l.experiments || 0), 0);

  const columns = React.useMemo(
    () => [
      { name: "S. No", selector: (r) => r.serial, width: "60px" },
      {
        name: "Lab",
        selector: (r) => r.labName,
        sortable: true,
        grow: 3,
        minWidth: "150px",
        wrap: true,
        cell: (r) =>
          r.labUrl ? (
            <a href={r.labUrl} target="_blank" rel="noreferrer" className="table-link font-semibold">
              {r.labName}
            </a>
          ) : (
            r.labName
          ),
      },
      { name: "Institute", selector: (r) => r.institute, sortable: true, width: "90px" },
      { name: "Domain", selector: (r) => r.domain, sortable: true, grow: 2, minWidth: "130px", wrap: true },
      {
        name: "Phase",
        selector: (r) => r.phase,
        sortable: true,
        width: "145px",
        cell: (r) => <span className="dash-phase-pill">{phaseLabel(r.phase)}</span>,
      },
      {
        name: "Experiments",
        selector: (r) => r.experiments,
        sortable: true,
        width: "105px",
        // The experiment list opens only after signing in.
        cell: (r) =>
          publicView ? (
            <span>{r.experiments}</span>
          ) : (
            <Link className="table-link" to={`/dashboard/${r.repoName}`} title="See this lab's experiments">
              {r.experiments}
            </Link>
          ),
      },
      {
        name: "First hosted",
        selector: (r) => r.firstHosted,
        sortable: true,
        width: "115px",
        cell: (r) =>
          r.firstHosted ? formatDate(r.firstHosted) : <span className="text-gray-400">Not recorded</span>,
      },
      {
        name: "Last updated",
        selector: (r) => r.lastUpdated,
        sortable: true,
        width: "115px",
        cell: (r) => formatDate(r.lastUpdated),
      },
      {
        name: "Reported date",
        selector: (r) => r.reportedOn,
        sortable: true,
        width: canEditReportedDate ? "165px" : "125px",
        cell: (r) => (
          <ReportedDateCell
            key={`${r.repoName}-${r.reportedOn}`}
            lab={r}
            canEdit={canEditReportedDate}
            formatDate={formatDate}
            onSaved={onLabChanged}
          />
        ),
      },
      {
        name: "Version",
        selector: (r) => r.liveTag,
        width: "85px",
        cell: (r) =>
          r.liveTag ? (
            <a href={`${r.repoUrl}/releases/tag/${encodeURIComponent(r.liveTag)}`} target="_blank" rel="noreferrer" className="table-link">
              {r.liveTag}
            </a>
          ) : (
            ""
          ),
      },
    ].map((column) => ({ ...column, center: true })),
    [formatDate, canEditReportedDate, onLabChanged, publicView]
  );

  return (
    <div className="flex flex-col px-6 pb-10 pt-5 gap-5">
      <section className="vl-section">
      <div className="vl-section-head">
        <h2 className="vl-section-title">Hosted labs</h2>
        <button className="btn-p" onClick={() => downloadCsv(rows)} disabled={!rows.length}>
          Download CSV
        </button>
      </div>
      <div className="vl-section-body flush">
      <div className="flex flex-row flex-wrap items-center gap-3 px-5 py-3">
        <span className="text-gray-700">
          <strong>{rows.length}</strong> {rows.length === 1 ? "lab" : "labs"},{" "}
          <strong>{experiments.toLocaleString("en-IN")}</strong> experiments
          {filtered && <span className="text-gray-500"> (filtered from {labs.length} labs)</span>}
        </span>
      </div>

      <div className="overflow-x-auto">
        <DataTable
          columns={columns}
          data={rows}
          pagination
          paginationPerPage={25}
          paginationRowsPerPageOptions={[25, 50, 100, 300]}
          highlightOnHover
          customStyles={tableStyles}
          fixedHeader
          fixedHeaderScrollHeight="calc(100vh - 240px)"
          noDataComponent={<div className="p-6 text-gray-500">No labs match these filters.</div>}
        />
      </div>
      </div>
      </section>
    </div>
  );
}

// Portal table style: navy uppercase headings on grey, white rows.
const tableStyles = {
  headRow: { style: { minHeight: "46px", backgroundColor: "#F7F8FA", borderBottom: "2px solid #DDE3EB" } },
  headCells: {
    style: {
      color: "#1C2B40",
      fontSize: "11px",
      fontWeight: 700,
      letterSpacing: "0.05em",
      textTransform: "uppercase",
      textAlign: "center",
      paddingLeft: "8px",
      paddingRight: "8px",
      // Long headings wrap onto two lines instead of being cut off.
      "& div": { whiteSpace: "normal", overflow: "visible", textOverflow: "clip" },
    },
  },
  rows: { style: { borderBottomColor: "#DDE3EB" } },
  cells: {
    style: {
      color: "#1C2B40",
      fontSize: "14px",
      paddingTop: "10px",
      paddingBottom: "10px",
      paddingLeft: "8px",
      paddingRight: "8px",
      textAlign: "center",
      // Wrap long names between words, never in the middle of one.
      "& div": { wordBreak: "normal", overflowWrap: "break-word", hyphens: "manual" },
      wordBreak: "normal",
    },
  },
};

export default DashboardLabs;
