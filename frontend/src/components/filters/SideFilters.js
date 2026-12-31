import React from "react";
import { createPortal } from "react-dom";

// Shared parts of the filters shown in the left menu (Dashboard, Hosting
// History, Onboarding History):
// - FilterPanel: the panel itself, which opens and closes from its heading
//   and starts closed.
// - Section: one filter that opens and closes (Institute, Hosting date, ...).
// - Facet: a Section of ticked boxes with counts, a search box when the list
//   is long, and "+ N more".
// - TextSearch, DateRange, NumberRange: other kinds of filter.
// - InMenu: draws the panel into the left menu's slot when there is one, and
//   otherwise at the top of the page.

const Chevron = ({ open }) => (
  <svg className={`facet-chevron ${open ? "open" : ""}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 15l6-6 6 6" />
  </svg>
);

export const SearchIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

let nextId = 0;
const useId = (prefix) => {
  const ref = React.useRef(null);
  if (ref.current === null) {
    nextId += 1;
    ref.current = `${prefix}-${nextId}`;
  }
  return ref.current;
};

// active: how many filters are set (shown on the heading); countText: e.g.
// "Showing 12 of 271 labs"; onClear: clears every filter.
export function FilterPanel({ side, active = 0, countText, onClear, children }) {
  const [open, setOpen] = React.useState(false);
  const id = useId("filters");
  return (
    <section className={`facets ${side ? "side" : "page"} ${open ? "is-open" : "is-closed"}`} aria-label="Filters">
      <div className="facets-head">
        <button type="button" className="facets-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          <span className="facets-title">
            Filters
            {active > 0 && <span className="facet-badge">{active}</span>}
          </span>
          <Chevron open={open} />
        </button>
        {active > 0 && (
          <button type="button" className="facets-clear" onClick={onClear}>
            Clear all
          </button>
        )}
      </div>
      {(open || active > 0) && countText && <div className="facets-count">{countText}</div>}
      {open && (
        <div id={id} className="facets-body">
          {children}
        </div>
      )}
    </section>
  );
}

export function Section({ title, badge = 0, children, defaultOpen = false }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const id = useId("facet");
  return (
    <div className="facet">
      <button type="button" className="facet-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <span>
          {title}
          {badge > 0 && <span className="facet-badge">{badge}</span>}
        </span>
        <Chevron open={open} />
      </button>
      {open && (
        <div id={id} className="facet-body">
          {children}
        </div>
      )}
    </div>
  );
}

const SHOWN = 6;

// options: [{ value, label, count }], already in the order to show;
// selected: the ticked values; onToggle(value).
export function Facet({ title, plural, options, selected, onToggle }) {
  const [query, setQuery] = React.useState("");
  const [expanded, setExpanded] = React.useState(false);

  const q = query.trim().toLowerCase();
  // Options with nothing under the other filters are left out, unless ticked.
  const matching = options.filter(
    (o) => (o.count > 0 || selected.includes(o.value)) && (!q || o.label.toLowerCase().includes(q))
  );
  const visible = expanded || q ? [...matching] : matching.slice(0, SHOWN);
  for (const o of matching) if (selected.includes(o.value) && !visible.includes(o)) visible.push(o);
  const hidden = matching.length - visible.length;

  return (
    <Section title={title} badge={selected.length}>
      {options.length > SHOWN && (
        <label className="facet-search">
          <SearchIcon />
          <input
            type="search"
            placeholder={`Search ${title.toLowerCase()}`}
            aria-label={`Search ${plural}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      <ul className="facet-list">
        {visible.map((o) => (
          <li key={o.value || "none"}>
            <label className={`facet-option ${o.count === 0 ? "empty" : ""}`}>
              <input type="checkbox" checked={selected.includes(o.value)} onChange={() => onToggle(o.value)} />
              <span className="facet-label">{o.label}</span>
              <span className="facet-count">{o.count}</span>
            </label>
          </li>
        ))}
        {visible.length === 0 && <li className="facet-none">No {plural} match</li>}
      </ul>
      {!q && hidden > 0 && (
        <button type="button" className="facet-more" onClick={() => setExpanded(true)}>
          + {hidden} more
        </button>
      )}
      {!q && expanded && matching.length > SHOWN && (
        <button type="button" className="facet-more" onClick={() => setExpanded(false)}>
          Show less
        </button>
      )}
    </Section>
  );
}

export function TextSearch({ value, onChange, placeholder, label }) {
  return (
    <div className="facet facet-text">
      <label className="facet-search">
        <SearchIcon />
        <input type="search" placeholder={placeholder} aria-label={label || placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  );
}

// A From-To range of dates (YYYY-MM-DD), optionally for one of several date
// fields (fields: [{ value, label }]).
export function DateRange({ title, fields, field, onField, from, to, onChange }) {
  const set = from || to ? 1 : 0;
  return (
    <Section title={title} badge={set}>
      {fields && (
        <label className="side-field">
          <span>Date of</span>
          <select value={field} onChange={(e) => onField(e.target.value)}>
            {fields.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="side-field">
        <span>From</span>
        <input type="date" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} />
      </label>
      <label className="side-field">
        <span>To</span>
        <input type="date" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} />
      </label>
    </Section>
  );
}

export function NumberRange({ title, min, max, onChange }) {
  const set = min !== "" || max !== "" ? 1 : 0;
  return (
    <Section title={title} badge={set}>
      <div className="side-range">
        <label className="side-field">
          <span>Min</span>
          <input type="number" min="0" value={min} onChange={(e) => onChange({ min: e.target.value, max })} />
        </label>
        <label className="side-field">
          <span>Max</span>
          <input type="number" min="0" value={max} onChange={(e) => onChange({ min, max: e.target.value })} />
        </label>
      </div>
    </Section>
  );
}

// Counts for a Facet: how many rows would match with each value ticked, given
// every other filter (rowsWithoutThis: the rows that pass all other filters).
export function facetOptions(allRows, rowsWithoutThis, valueOf, labelOf = (v) => v || "Not set", order = "count") {
  const counts = new Map();
  for (const r of allRows) counts.set(valueOf(r), 0);
  for (const r of rowsWithoutThis) {
    const v = valueOf(r);
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  const list = [...counts.entries()].map(([value, count]) => ({ value, count, label: labelOf(value) }));
  if (typeof order === "function") return list.sort(order);
  return order === "label"
    ? list.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
    : list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export const toggleIn = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

// Draws the filters into the left menu (slot) and, without a slot or on a
// narrow screen, at the top of the page. render(side) returns the panel.
export function InMenu({ slot, render }) {
  return (
    <>
      {slot && createPortal(render(true), slot)}
      <div className={slot ? "dash-filters-narrow" : ""}>{render(false)}</div>
    </>
  );
}
