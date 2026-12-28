import React from "react";
import { phaseLabel } from "../../utils/phases";

// Filters shared by the Dashboard's Summary and All labs tabs: what is set on
// one tab applies on the other.

export const NO_FILTERS = { search: "", institute: "", domain: "", phase: "" };

export const hasFilters = (filters) => Object.values(filters).some(Boolean);

export const filterLabs = (labs, filters) => {
  const q = filters.search.trim().toLowerCase();
  return labs.filter(
    (l) =>
      (!filters.institute || l.institute === filters.institute) &&
      (!filters.domain || l.domain === filters.domain) &&
      (filters.phase === "" || l.phase === filters.phase) &&
      (!q || [l.labName, l.repoName, l.institute, l.domain].some((v) => (v || "").toLowerCase().includes(q)))
  );
};

const uniqueSorted = (labs, field) =>
  [...new Set(labs.map((l) => l[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b));

function DashboardFilters({ labs, phases, filters, setFilters, shown, side = false }) {
  const set = (changes) => setFilters((f) => ({ ...f, ...changes }));
  const institutes = React.useMemo(() => uniqueSorted(labs, "institute"), [labs]);
  const domains = React.useMemo(() => uniqueSorted(labs, "domain"), [labs]);
  const filtered = hasFilters(filters);

  // In the left menu: the same filters, stacked.
  if (side) {
    return (
      <div className="side-filters">
        <div className="side-filters-head">
          <span>Filters</span>
          {filtered && (
            <button className="side-filters-clear" onClick={() => setFilters(NO_FILTERS)}>
              Clear
            </button>
          )}
        </div>
        <label className="side-filter">
          <span>Search</span>
          <input
            type="search"
            placeholder="Lab, institute or domain"
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
          />
        </label>
        <label className="side-filter">
          <span>Institute</span>
          <select value={filters.institute} onChange={(e) => set({ institute: e.target.value })}>
            <option value="">All institutes</option>
            {institutes.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
        </label>
        <label className="side-filter">
          <span>Domain</span>
          <select value={filters.domain} onChange={(e) => set({ domain: e.target.value })}>
            <option value="">All domains</option>
            {domains.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="side-filter">
          <span>Phase</span>
          <select value={filters.phase} onChange={(e) => set({ phase: e.target.value })}>
            <option value="">All phases</option>
            {phases.map((p) => (
              <option key={p || "none"} value={p}>
                {phaseLabel(p)}
              </option>
            ))}
          </select>
        </label>
        <div className="side-filters-count">
          {filtered ? `Showing ${shown} of ${labs.length} labs` : `All ${labs.length} labs`}
        </div>
      </div>
    );
  }

  return (
    <section className="vl-section">
      <div className="vl-section-head">
        <h2 className="vl-section-title">
          Filters
          {filtered && (
            <span className="vl-section-note">
              {" "}
              (showing {shown} of {labs.length} labs)
            </span>
          )}
        </h2>
        {filtered && (
          <button className="link-button" onClick={() => setFilters(NO_FILTERS)}>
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
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 filter-label">
          Domain
          <select className="filter-input" value={filters.domain} onChange={(e) => set({ domain: e.target.value })}>
            <option value="">All domains</option>
            {domains.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 filter-label">
          Phase
          <select className="filter-input" value={filters.phase} onChange={(e) => set({ phase: e.target.value })}>
            <option value="">All phases</option>
            {phases.map((p) => (
              <option key={p || "none"} value={p}>
                {phaseLabel(p)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

export default DashboardFilters;
