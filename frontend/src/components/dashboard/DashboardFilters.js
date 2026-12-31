import React from "react";
import { phaseLabel, comparePhases } from "../../utils/phases";
import { FilterPanel, Facet, TextSearch, facetOptions, toggleIn } from "../filters/SideFilters";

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

const labelFor = (key, value) => (key === "phase" ? phaseLabel(value) : value || "Not set");

// side: drawn in the left menu; otherwise at the top of the page.
function DashboardFilters({ labs, filters, setFilters, shown, side = false }) {
  const filtered = hasFilters(filters);
  const active =
    ((filters.search || "").trim() ? 1 : 0) + FACETS.reduce((n, f) => n + listOf(filters[f.key]).length, 0);

  return (
    <FilterPanel
      side={side}
      active={active}
      countText={filtered ? `Showing ${shown} of ${labs.length} labs` : `All ${labs.length} labs`}
      onClear={() => setFilters(NO_FILTERS)}
    >
      <TextSearch
        value={filters.search}
        onChange={(search) => setFilters((f) => ({ ...f, search }))}
        placeholder="Search labs"
        label="Search labs by lab, repository, institute or domain"
      />
      {FACETS.map((facet) => (
        <Facet
          key={facet.key}
          title={facet.title}
          plural={facet.all}
          selected={listOf(filters[facet.key])}
          onToggle={(value) => setFilters((f) => ({ ...f, [facet.key]: toggleIn(listOf(f[facet.key]), value) }))}
          options={facetOptions(
            labs,
            filterLabs(labs, filters, facet.key),
            (l) => valueOf(l, facet.key),
            (v) => labelFor(facet.key, v),
            facet.key === "phase" ? (a, b) => comparePhases(a.value, b.value) : "count"
          )}
        />
      ))}
    </FilterPanel>
  );
}

export default DashboardFilters;
