import React from "react";
import DataTable from "react-data-table-component";
import { Link } from "react-router-dom";
import { phaseLabel } from "../../utils/phases";

// The Dashboard's "All labs" tab: every hosted lab, filterable, with a link
// to each lab's experiments and a CSV download of what is shown.

const uniqueSorted = (labs, field) =>
  [...new Set(labs.map((l) => l[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b));

const csvCell = (value) => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const downloadCsv = (rows) => {
  const header = ["S. No", "Lab", "Institute", "Domain", "Phase", "Experiments", "First hosted", "Last updated", "Current version", "Times hosted", "Lab URL", "Repository"];
  const lines = rows.map((l, i) =>
    [i + 1, l.labName, l.institute, l.domain, phaseLabel(l.phase), l.experiments, l.firstHosted, l.lastUpdated, l.liveTag, l.timesHosted, l.labUrl, l.repoUrl]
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

function DashboardLabs({ labs, phases, filters, setFilters, clearFilters, formatDate }) {
  const set = (changes) => setFilters((f) => ({ ...f, ...changes }));
  const institutes = React.useMemo(() => uniqueSorted(labs, "institute"), [labs]);
  const domains = React.useMemo(() => uniqueSorted(labs, "domain"), [labs]);
  const filtered = Object.values(filters).some(Boolean);

  const rows = React.useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return labs
      .filter(
        (l) =>
          (!filters.institute || l.institute === filters.institute) &&
          (!filters.domain || l.domain === filters.domain) &&
          (filters.phase === "" || l.phase === filters.phase) &&
          (!q ||
            [l.labName, l.repoName, l.institute, l.domain].some((v) =>
              (v || "").toLowerCase().includes(q)
            ))
      )
      .map((l, i) => ({ ...l, serial: i + 1 }));
  }, [labs, filters]);

  const experiments = rows.reduce((s, l) => s + (l.experiments || 0), 0);

  const columns = React.useMemo(
    () => [
      { name: "S. No", selector: (r) => r.serial, width: "80px" },
      {
        name: "Lab",
        selector: (r) => r.labName,
        sortable: true,
        grow: 3,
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
      { name: "Institute", selector: (r) => r.institute, sortable: true, width: "120px" },
      { name: "Domain", selector: (r) => r.domain, sortable: true, grow: 2, wrap: true },
      {
        name: "Phase",
        selector: (r) => r.phase,
        sortable: true,
        width: "170px",
        cell: (r) => <span className="dash-phase-pill">{phaseLabel(r.phase)}</span>,
      },
      {
        name: "Experiments",
        selector: (r) => r.experiments,
        sortable: true,
        right: true,
        width: "155px",
        cell: (r) => (
          <Link className="table-link" to={`/dashboard/${r.repoName}`} title="See this lab's experiments">
            {r.experiments}
          </Link>
        ),
      },
      {
        name: "First hosted",
        selector: (r) => r.firstHosted,
        sortable: true,
        width: "150px",
        cell: (r) =>
          r.firstHosted ? formatDate(r.firstHosted) : <span className="text-gray-400">Not recorded</span>,
      },
      {
        name: "Last updated",
        selector: (r) => r.lastUpdated,
        sortable: true,
        width: "150px",
        cell: (r) => formatDate(r.lastUpdated),
      },
      {
        name: "Version",
        selector: (r) => r.liveTag,
        width: "110px",
        cell: (r) =>
          r.liveTag ? (
            <a href={`${r.repoUrl}/releases/tag/${encodeURIComponent(r.liveTag)}`} target="_blank" rel="noreferrer" className="table-link">
              {r.liveTag}
            </a>
          ) : (
            ""
          ),
      },
    ],
    [formatDate]
  );

  return (
    <div className="flex flex-col px-6 pb-10 pt-4 gap-5">
      <section className="vl-section">
      <div className="vl-section-head">
        <h2 className="vl-section-title">Filters</h2>
        {filtered && (
          <button className="link-button" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>
      <div className="vl-section-body flex flex-row flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 filter-label flex-1 min-w-[220px]">
          Search
          <input
            type="search"
            className="filter-input"
            placeholder="Lab, repository, institute or domain"
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 filter-label">
          Institute
          <select className="filter-input" value={filters.institute} onChange={(e) => set({ institute: e.target.value })}>
            <option value="">All institutes</option>
            {institutes.map((i) => (
              <option key={i} value={i}>{i}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 filter-label">
          Domain
          <select className="filter-input" value={filters.domain} onChange={(e) => set({ domain: e.target.value })}>
            <option value="">All domains</option>
            {domains.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 filter-label">
          Phase
          <select className="filter-input" value={filters.phase} onChange={(e) => set({ phase: e.target.value })}>
            <option value="">All phases</option>
            {phases.map((p) => (
              <option key={p || "none"} value={p}>{phaseLabel(p)}</option>
            ))}
          </select>
        </label>
      </div>
      </section>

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

      <div className="overflow-hidden">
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
    style: { color: "#1C2B40", fontSize: "11px", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" },
  },
  rows: { style: { borderBottomColor: "#DDE3EB" } },
  cells: { style: { color: "#1C2B40", fontSize: "14px", paddingTop: "10px", paddingBottom: "10px" } },
};

export default DashboardLabs;
