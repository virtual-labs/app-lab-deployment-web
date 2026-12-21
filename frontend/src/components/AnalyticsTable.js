import DataTable from "react-data-table-component";
import React from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { SEARCH_API, tableStyle } from "../utils/config_data";

// Hosting Info: one row per hosted lab (its live version), with a summary,
// filters and a paginated table, in the style of the outreach tracker.

const GITHUB_PREFIX = "https://github.com/virtual-labs/";

// Columns as the API sends them ({ text, link }), with the kind of filter
// and sorting each one needs.
const COLUMNS = [
  { key: "Institute", type: "string", width: "110px" },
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

const EMPTY_FILTERS = {
  dateColumn: "",
  from: "",
  to: "",
  min: "",
  max: "",
  stringColumn: "",
  search: "",
};

const applyFilters = (rows, f) => {
  const search = f.search.trim().toLowerCase();
  const from = f.from ? toTime(f.from) : null;
  const to = f.to ? toTime(f.to) : null;
  const min = f.min === "" ? null : Number(f.min);
  const max = f.max === "" ? null : Number(f.max);
  const stringCols = COLUMNS.filter((c) => c.type === "string" || c.type === "status");

  return rows.filter((row) => {
    if (f.dateColumn && (from !== null || to !== null)) {
      const t = toTime(textOf(row, f.dateColumn));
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
    if (search) {
      const cols = f.stringColumn
        ? stringCols.filter((c) => c.key === f.stringColumn)
        : stringCols;
      if (!cols.some((c) => textOf(row, c.key).toLowerCase().includes(search))) {
        return false;
      }
    }
    return true;
  });
};

function AnalyticsTable() {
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
  const filtered = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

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
    ],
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
    <div className="flex flex-col">
      <h1 className="text-2xl font-bold text-gray-800 px-5 pt-4 pb-2">Hosting Info</h1>
      <div className="flex flex-row flex-wrap gap-5 px-5 pb-5 pt-2">
        <SummaryBlock rows={rows} total={allRows.length} filtered={filtered} />
        <FilterBlock filters={filters} setFilters={setFilters} />
      </div>
      {error && <div className="mx-5 mb-3 text-red-600">{error}</div>}
      <div className="atable-parent">
        <DataTable
          columns={columns}
          data={data}
          progressPending={pending}
          customStyles={dashboardTableStyle}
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
    ["Labs hosted", filtered ? `${rows.length} of ${total}` : rows.length],
    ["Hosted in last 30 days", last30],
    ["Total experiments", experiments],
    ["Live on a reverted version", reverted],
  ];

  return (
    <div className="panel p-4 pt-2 w-72 flex-shrink-0">
      <h2 className="panel-title">Summary</h2>
      <div className="space-y-3">
        {items.map(([label, value]) => (
          <div key={label} className="flex justify-between items-center gap-3">
            <span className="text-gray-600">{label}:</span>
            <span className="font-semibold text-blue-600">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const FilterBlock = ({ filters, setFilters }) => {
  const set = (changes) => setFilters((f) => ({ ...f, ...changes }));
  const dateCols = COLUMNS.filter((c) => c.type === "date");
  const stringCols = COLUMNS.filter((c) => c.type === "string" || c.type === "status");
  const active = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

  return (
    <div className="panel p-3 pt-2 flex-1 min-w-0">
      <div className="flex flex-row items-center">
        <h2 className="panel-title flex-1">Filters</h2>
        {active && (
          <button className="link-button mb-2" onClick={() => setFilters(EMPTY_FILTERS)}>
            Clear filters
          </button>
        )}
      </div>
      <div className="flex flex-row flex-wrap gap-3">
        <div className="panel-inner p-3 flex flex-col gap-2">
          <label className="text-gray-700">Date</label>
          <div className="flex flex-row flex-wrap items-center gap-2">
            <select
              className="filter-input"
              value={filters.dateColumn}
              onChange={(e) => set({ dateColumn: e.target.value })}
              aria-label="Date column"
            >
              <option value="">Select filter</option>
              {dateCols.map((c) => (
                <option key={c.key} value={c.key}>
                  {labelOf(c)}
                </option>
              ))}
            </select>
            <input
              type="date"
              className="filter-input"
              value={filters.from}
              disabled={!filters.dateColumn}
              onChange={(e) => set({ from: e.target.value })}
              aria-label="From date"
            />
            <span className="text-gray-600">to</span>
            <input
              type="date"
              className="filter-input"
              value={filters.to}
              disabled={!filters.dateColumn}
              onChange={(e) => set({ to: e.target.value })}
              aria-label="To date"
            />
          </div>
        </div>

        <div className="panel-inner p-3 flex flex-col gap-2">
          <label className="text-gray-700">Experiments</label>
          <div className="flex flex-row items-center gap-2">
            <input
              type="number"
              min="0"
              className="filter-input w-20"
              placeholder="Min"
              value={filters.min}
              onChange={(e) => set({ min: e.target.value })}
              aria-label="Minimum experiments"
            />
            <span className="text-gray-600">to</span>
            <input
              type="number"
              min="0"
              className="filter-input w-20"
              placeholder="Max"
              value={filters.max}
              onChange={(e) => set({ max: e.target.value })}
              aria-label="Maximum experiments"
            />
          </div>
        </div>

        <div className="panel-inner p-3 flex flex-col gap-2 flex-1 min-w-[260px]">
          <label className="text-gray-700">Search</label>
          <div className="flex flex-row items-center gap-2">
            <select
              className="filter-input"
              value={filters.stringColumn}
              onChange={(e) => set({ stringColumn: e.target.value })}
              aria-label="Search in column"
            >
              <option value="">All columns</option>
              {stringCols.map((c) => (
                <option key={c.key} value={c.key}>
                  {labelOf(c)}
                </option>
              ))}
            </select>
            <input
              type="search"
              className="filter-input flex-1 min-w-0"
              placeholder="Lab, institute, requester..."
              value={filters.search}
              onChange={(e) => set({ search: e.target.value })}
              aria-label="Search text"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

const dashboardTableStyle = {
  ...tableStyle,
  headRow: {
    style: {
      minHeight: "64px",
      border: "none",
      backgroundColor: "#F5F5F5",
    },
  },
  headCells: {
    style: {
      color: "#202124",
      fontSize: "15px",
      whiteSpace: "normal",
    },
  },
  cells: {
    style: {
      fontSize: "14px",
      paddingTop: "10px",
      paddingBottom: "10px",
    },
  },
};

export default AnalyticsTable;
