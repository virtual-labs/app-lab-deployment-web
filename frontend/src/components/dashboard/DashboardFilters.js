import React from "react";
import { phaseLabel, comparePhases } from "../../utils/phases";

// Filters shared by the Summary and Labs and Experiments pages: what is set
// on one page applies on the other. Institute, Domain and Phase each take
// any number of values (ticked boxes); a lab matches when it is in one of
// the ticked values of every filter that has some.

export const NO_FILTERS = { search: "", institute: [], domain: [], phase: [] };

const FACETS = [
  { key: "institute", title: "Institute", all: "institutes" },
  { key: "domain", title: "Domain", all: "domains" },
  { key: "phase", title: "Phase", all: "phases" },
];

// A lab's value for a filter, as text, so a missing phase can still be ticked.
const valueOf = (lab, key) => String(lab[key] ?? "");

const listOf = (v) => (Array.isArray(v) ? v : v ? [String(v)] : []);

export const hasFilters = (filters) =>
  Boolean((filters.search || "").trim()) || FACETS.some((f) => listOf(filters[f.key]).length > 0);

// skip: leave one filter out, to count what ticking its boxes would give.
export const filterLabs = (labs, filters, skip = null) => {
  const q = (filters.search || "").trim().toLowerCase();
  const picked = FACETS.filter((f) => f.key !== skip).map((f) => [f.key, new Set(listOf(filters[f.key]))]);
  return labs.filter(
    (l) =>
      picked.every(([key, set]) => set.size === 0 || set.has(valueOf(l, key))) &&
      (!q || [l.labName, l.repoName, l.institute, l.domain].some((v) => (v || "").toLowerCase().includes(q)))
  );
};

const SHOWN = 6;

const labelFor = (key, value) => (key === "phase" ? phaseLabel(value) : value || "Not set");

const SearchIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

// One filter: a heading that opens and closes it, a search box when the list
// is long, ticked boxes with counts, and "+ N more".
function Facet({ facet, labs, filters, setFilters, open, onToggle, idPrefix }) {
  const [query, setQuery] = React.useState("");
  const [expanded, setExpanded] = React.useState(false);
  const selected = listOf(filters[facet.key]);

  // Counts follow every other filter, so they show what ticking a box gives.
  const options = React.useMemo(() => {
    const all = new Map();
    for (const lab of labs) all.set(valueOf(lab, facet.key), 0);
    for (const lab of filterLabs(labs, filters, facet.key)) {
      const v = valueOf(lab, facet.key);
      all.set(v, all.get(v) + 1);
    }
    const list = [...all.entries()].map(([value, count]) => ({ value, count, label: labelFor(facet.key, value) }));
    return facet.key === "phase"
      ? list.sort((a, b) => comparePhases(a.value, b.value))
      : list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [labs, filters, facet.key]);

  const q = query.trim().toLowerCase();
  // Options with no labs under the other filters are left out, unless ticked.
  const matching = options.filter(
    (o) => (o.count > 0 || selected.includes(o.value)) && (!q || o.label.toLowerCase().includes(q))
  );
  const visible = expanded || q ? [...matching] : matching.slice(0, SHOWN);
  // A ticked box stays in view even when it is past the first few.
  for (const o of matching) if (selected.includes(o.value) && !visible.includes(o)) visible.push(o);
  const hidden = matching.length - visible.length;

  const toggle = (value) =>
    setFilters((f) => {
      const now = listOf(f[facet.key]);
      return { ...f, [facet.key]: now.includes(value) ? now.filter((v) => v !== value) : [...now, value] };
    });

  const panelId = `${idPrefix}-${facet.key}`;
  return (
    <div className="facet">
      <button className="facet-head" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <span>
          {facet.title}
          {selected.length > 0 && <span className="facet-badge">{selected.length}</span>}
        </span>
        <svg className={`facet-chevron ${open ? "open" : ""}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 15l6-6 6 6" />
        </svg>
      </button>
      {open && (
        <div id={panelId} className="facet-body">
          {options.length > SHOWN && (
            <label className="facet-search">
              <SearchIcon />
              <input
                type="search"
                placeholder={`Search ${facet.title.toLowerCase()}`}
                aria-label={`Search ${facet.all}`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          <ul className="facet-list">
            {visible.map((o) => (
              <li key={o.value || "none"}>
                <label className={`facet-option ${o.count === 0 ? "empty" : ""}`}>
                  <input type="checkbox" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
                  <span className="facet-label">{o.label}</span>
                  <span className="facet-count">{o.count}</span>
                </label>
              </li>
            ))}
            {visible.length === 0 && <li className="facet-none">No {facet.all} match</li>}
          </ul>
          {!q && hidden > 0 && (
            <button className="facet-more" onClick={() => setExpanded(true)}>
              + {hidden} more
            </button>
          )}
          {!q && expanded && matching.length > SHOWN && (
            <button className="facet-more" onClick={() => setExpanded(false)}>
              Show less
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// side: drawn in the left menu; otherwise at the top of the page, with the
// filters side by side.
function DashboardFilters({ labs, filters, setFilters, shown, side = false }) {
  // Every filter starts closed; a ticked one shows its count on the heading.
  const [open, setOpen] = React.useState({ institute: false, domain: false, phase: false });
  const filtered = hasFilters(filters);
  const idPrefix = side ? "side-facet" : "page-facet";

  return (
    <section className={`facets ${side ? "side" : "page"}`} aria-label="Filters">
      <div className="facets-head">
        <h2>Filters</h2>
        {filtered && (
          <button className="facets-clear" onClick={() => setFilters(NO_FILTERS)}>
            Clear all
          </button>
        )}
      </div>
      <div className="facets-count">
        {filtered ? `Showing ${shown} of ${labs.length} labs` : `All ${labs.length} labs`}
      </div>
      <div className="facets-body">
        <div className="facet facet-text">
          <label className="facet-search">
            <SearchIcon />
            <input
              type="search"
              placeholder="Search labs"
              aria-label="Search labs by lab, repository, institute or domain"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            />
          </label>
        </div>
        {FACETS.map((facet) => (
          <Facet
            key={facet.key}
            facet={facet}
            labs={labs}
            filters={filters}
            setFilters={setFilters}
            open={open[facet.key]}
            onToggle={() => setOpen((o) => ({ ...o, [facet.key]: !o[facet.key] }))}
            idPrefix={idPrefix}
          />
        ))}
      </div>
    </section>
  );
}

export default DashboardFilters;
