import DataTable from "react-data-table-component";
import React from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { SEARCH_API, tableStyle } from "../utils/config_data";
import { FilterPanel, Facet, TextSearch, DateRange, NumberRange, InMenu, facetOptions, toggleIn } from "./filters/SideFilters";

// Reports > Hosting History: one row per hosted lab (its live version), with a summary,
// filters and a paginated table, in the style of the outreach tracker.

const GITHUB_PREFIX = "https://github.com/virtual-labs/";

// Columns as the API sends them ({ text, link }), with the kind of filter
// and sorting each one needs.
const COLUMNS = [
  { key: "Institute", type: "string", width: "130px" },
  { key: "Lab Name", type: "string", width: "230px" },
  { key: "Phase", type: "string", width: "110px" },
  { key: "Hosted URL", type: "link", width: "100px" },
  { key: "Remarks", type: "string", width: "220px" },
  { key: "No.of Experiment", name: "Experiments", type: "number", width: "145px" },
  { key: "Hosting request date", name: "Request Date", type: "date", width: "130px" },
  { key: "Hosting Date", type: "date", width: "130px" },
  { key: "Current Tag", type: "link", width: "115px" },
  { key: "Previous Tag", type: "link", width: "115px" },
  { key: "Link to Hosting Request", name: "Hosting Request", type: "link", width: "120px" },
  { key: "Hosting Requester", name: "Requester", type: "string", width: "150px" },
  { key: "Hosted By", type: "string", width: "130px" },
  { key: "Status", type: "status", width: "120px" },
];

const labelOf = (col) => col.name || col.key;
const textOf = (row, key) => (row[key] && row[key].text) || "";

// Dates arrive as YYYY-MM-DD; older data may still be MM/DD/YYYY.
const toTime = (text) => {
  if (!text) return NaN;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3]);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (us) return Date.UTC(+us[3], +us[1] - 1, +us[2]);
  return NaN;
};

const formatDate = (text) => {
  const t = toTime(text);
  if (Number.isNaN(t)) return text;
  return new Date(t).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};

const toNumber = (text) => {
  const n = parseInt(text, 10);
  return Number.isFinite(n) ? n : null;
};

const sortFor = (col) => {
  if (col.type === "date") {
    return (a, b) => (toTime(textOf(a, col.key)) || 0) - (toTime(textOf(b, col.key)) || 0);
  }
  if (col.type === "number") {
    return (a, b) => (toNumber(textOf(a, col.key)) ?? -1) - (toNumber(textOf(b, col.key)) ?? -1);
  }
  return (a, b) =>
    textOf(a, col.key).localeCompare(textOf(b, col.key), undefined, {
      numeric: true,
      sensitivity: "base",
    });
};

const repoOf = (row) => {
  const link = row["Lab Name"] && row["Lab Name"].link;
  return link && link.startsWith(GITHUB_PREFIX) ? link.slice(GITHUB_PREFIX.length) : "";
};

const renderCell = (row, col) => {
  const cell = row[col.key] || {};
  const text = cell.text || "";
  if (col.type === "status") {
    return text ? <span className={`status ${text}`}>{text}</span> : "";
  }
  if (col.type === "date") return formatDate(text);
  if (col.key === "No.of Experiment" && text && repoOf(row)) {
    return (
      <Link className="table-link" to={`/dashboard/${repoOf(row)}`} title="View experiments">
        {text}
      </Link>
    );
  }
  if (cell.link) {
    return (
      <a href={cell.link} target="_blank" rel="noreferrer" className="table-link">
        {text || "Link"}
      </a>
    );
  }
  return text;
};

// Filters (in the left menu): search text, ticked values for Institute,
// Phase, Status and Hosted by, a date range on one of the date columns, and
// a range of experiment counts.
const FACETS = [
  { key: "Institute", title: "Institute", plural: "institutes" },
  { key: "Phase", title: "Phase", plural: "phases" },
  { key: "Status", title: "Status", plural: "statuses" },
  { key: "Hosted By", title: "Hosted by", plural: "people" },
];

const EMPTY_FILTERS = {
  search: "",
  Institute: [],
  Phase: [],
  Status: [],
  "Hosted By": [],
  dateField: "Hosting Date",
  from: "",
  to: "",
  min: "",
  max: "",
};

const activeCount = (f) =>
  (f.search.trim() ? 1 : 0) +
  FACETS.reduce((n, c) => n + f[c.key].length, 0) +
  (f.from || f.to ? 1 : 0) +
  (f.min !== "" || f.max !== "" ? 1 : 0);

// skip: leave one ticked-box filter out, to count its options.
const applyFilters = (rows, f, skip = null) => {
  const search = f.search.trim().toLowerCase();
  const from = f.from ? toTime(f.from) : null;
  const to = f.to ? toTime(f.to) : null;
  const min = f.min === "" ? null : Number(f.min);
  const max = f.max === "" ? null : Number(f.max);
  const textCols = COLUMNS.filter((c) => c.type === "string" || c.type === "status");
  return rows.filter((row) => {
    for (const c of FACETS) {
      if (c.key !== skip && f[c.key].length && !f[c.key].includes(textOf(row, c.key))) return false;
    }
    if (from !== null || to !== null) {
      const t = toTime(textOf(row, f.dateField));
      if (Number.isNaN(t)) return false;
      if (from !== null && t < from) return false;
      if (to !== null && t > to) return false;
    }
    if (min !== null || max !== null) {
      const n = toNumber(textOf(row, "No.of Experiment"));
      if (n === null) return false;
      if (min !== null && n < min) return false;
      if (max !== null && n > max) return false;
    }
    if (search && !textCols.some((c) => textOf(row, c.key).toLowerCase().includes(search))) return false;
    return true;
  });
};

function AnalyticsTable({ filterSlot = null }) {
  const [pending, setPending] = React.useState(true);
  const [error, setError] = React.useState("");
  const [allRows, setAllRows] = React.useState([]);
  const [filters, setFilters] = React.useState(EMPTY_FILTERS);

  React.useEffect(() => {
    const get = async () => {
      try {
        const response = await axios.get(SEARCH_API + "/get_deployed_lab_list");
        setAllRows(response.data.deployedLabs || []);
      } catch (err) {
        console.log(err);
        setError("Could not load the hosting info. Try reloading the page.");
      } finally {
        setPending(false);
      }
    };
    get();
  }, []);

  const rows = React.useMemo(() => applyFilters(allRows, filters), [allRows, filters]);
  const filtered = activeCount(filters) > 0;

  const columns = React.useMemo(
    () => [
      {
        name: "S. No",
        selector: (row) => row._serial,
        width: "80px",
      },
      ...COLUMNS.map((col) => ({
        name: labelOf(col),
        cell: (row) => renderCell(row, col),
        sortable: col.type !== "link",
        sortFunction: col.type !== "link" ? sortFor(col) : undefined,
        wrap: true,
        width: col.width,
      })),
    ].map((column) => ({ ...column, center: true })),
    []
  );

  // Newest hosting first; S. No counts within the current filter.
  const data = React.useMemo(() => {
    const sorted = [...rows].sort(
      (a, b) => (toTime(textOf(b, "Hosting Date")) || 0) - (toTime(textOf(a, "Hosting Date")) || 0)
    );
    return sorted.map((row, i) => ({ ...row, _serial: i + 1 }));
  }, [rows]);

  return (
    <div className="flex flex-col gap-5 px-6 pt-5 pb-10">
      <div>
        <h1 className="page-h">Hosting History</h1>
        <p className="page-sub">
          The live version of every hosted lab. Numbers follow the filters.
        </p>
      </div>
      <InMenu
        slot={filterSlot}
        render={(side) => <HostingFilters side={side} allRows={allRows} shown={rows.length} filters={filters} setFilters={setFilters} />}
      />
      <SummaryBlock rows={rows} total={allRows.length} filtered={filtered} />
      {error && <div className="vl-message error">{error}</div>}
      <section className="vl-section">
        <div className="vl-section-head">
          <h2 className="vl-section-title">Hosted labs</h2>
          <span className="vl-section-note">Newest hosting first</span>
        </div>
        <div className="vl-section-body flush">
          <DataTable
            columns={columns}
            data={data}
            progressPending={pending}
            customStyles={dashboardTableStyle}
            fixedHeader
            fixedHeaderScrollHeight="calc(100vh - 240px)"
            pagination
            paginationPerPage={25}
            paginationRowsPerPageOptions={[10, 25, 50, 100]}
            highlightOnHover
            noDataComponent={
              <div className="p-6 text-gray-500">
                {filtered ? "No labs match these filters." : "No hosted labs yet."}
              </div>
            }
          />
        </div>
      </section>
    </div>
  );
}

const SummaryBlock = ({ rows, total, filtered }) => {
  const now = Date.now();
  const last30 = rows.filter((row) => {
    const t = toTime(textOf(row, "Hosting Date"));
    return !Number.isNaN(t) && now - t <= 30 * 24 * 60 * 60 * 1000;
  }).length;
  const experiments = rows.reduce(
    (sum, row) => sum + (toNumber(textOf(row, "No.of Experiment")) || 0),
    0
  );
  const reverted = rows.filter((row) => textOf(row, "Status") === "Reverted").length;

  const items = [
    ["Labs hosted", rows.length, filtered ? `of ${total} labs, with these filters` : "Labs with a live version"],
    ["Hosted in last 30 days", last30, "Labs hosted or re-hosted"],
    ["Total experiments", experiments.toLocaleString("en-IN"), "In the labs shown"],
    ["Live on a reverted version", reverted, "Rolled back to an earlier tag"],
  ];

  return (
    <section className="dash-tiles" aria-label="Summary">
      {items.map(([label, value, sub]) => (
        <div key={label} className="dash-tile">
          <span className="dash-tile-label">{label}</span>
          <span className="dash-tile-value">{value}</span>
          <span className="dash-tile-sub">{sub}</span>
        </div>
      ))}
    </section>
  );
};

const HostingFilters = ({ side, allRows, shown, filters, setFilters }) => {
  const set = (changes) => setFilters((f) => ({ ...f, ...changes }));
  const active = activeCount(filters);
  const dateFields = COLUMNS.filter((c) => c.type === "date").map((c) => ({ value: c.key, label: labelOf(c) }));
  return (
    <FilterPanel
      side={side}
      active={active}
      countText={active ? `Showing ${shown} of ${allRows.length} labs` : `All ${allRows.length} labs`}
      onClear={() => setFilters(EMPTY_FILTERS)}
    >
      <TextSearch
        value={filters.search}
        onChange={(search) => set({ search })}
        placeholder="Search labs"
        label="Search lab, institute, remarks, requester and other text columns"
      />
      {FACETS.map((c) => (
        <Facet
          key={c.key}
          title={c.title}
          plural={c.plural}
          selected={filters[c.key]}
          onToggle={(value) => setFilters((f) => ({ ...f, [c.key]: toggleIn(f[c.key], value) }))}
          options={facetOptions(allRows, applyFilters(allRows, filters, c.key), (r) => textOf(r, c.key), undefined, c.key === "Phase" ? "label" : "count")}
        />
      ))}
      <DateRange
        title="Date"
        fields={dateFields}
        field={filters.dateField}
        onField={(dateField) => set({ dateField })}
        from={filters.from}
        to={filters.to}
        onChange={(range) => set(range)}
      />
      <NumberRange title="Experiments" min={filters.min} max={filters.max} onChange={(range) => set(range)} />
    </FilterPanel>
  );
};

// Portal table style: navy uppercase headings on grey, white rows.
const dashboardTableStyle = {
  ...tableStyle,
  headRow: {
    style: {
      minHeight: "52px",
      backgroundColor: "#F7F8FA",
      borderBottom: "2px solid #DDE3EB",
    },
  },
  headCells: {
    style: {
      color: "#1C2B40",
      fontSize: "11px",
      fontWeight: 700,
      letterSpacing: "0.05em",
      textTransform: "uppercase",
      whiteSpace: "normal",
      textAlign: "center",
    },
  },
  rows: {
    style: { borderBottomColor: "#DDE3EB" },
    highlightOnHoverStyle: { backgroundColor: "#F7F8FB", outline: "none" },
  },
  cells: {
    style: {
      color: "#1C2B40",
      fontSize: "14px",
      paddingTop: "10px",
      paddingBottom: "10px",
      textAlign: "center",
      "& div": { textAlign: "center" },
    },
  },
};

export default AnalyticsTable;
