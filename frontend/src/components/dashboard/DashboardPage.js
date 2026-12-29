import React from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { SEARCH_API, PUBLIC_API } from "../../utils/config_data";
import { phaseLabel, comparePhases } from "../../utils/phases";
import { fyStart, fyLabel, fyShort, currentFyStart } from "../../utils/financialYear";
import DashboardLabs from "./DashboardLabs";
import DashboardFilters, { NO_FILTERS, filterLabs, hasFilters } from "./DashboardFilters";

// Two pages, for every role, built from the same lab list and the same
// filters (kept in Main.js, so they carry over between the pages):
// - Summary (page="summary"): totals, then tabs: financial year, labs by
//   phase, institute-wise and domain-wise.
// - Labs and Experiments (page="labs"): the full list of hosted labs.
// The filters are drawn into the left menu (filterSlot). When the menu has
// no room for them (collapsed, narrow screen, Dashboard closed), they show
// at the top of the page instead.
// The summaries are worked out here from the filtered lab list, so they
// always agree with it.

const formatDate = (iso) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};

const number = (n) => (n || 0).toLocaleString("en-IN");

// Groups labs by a field: labs, experiments, labs per phase, last hosted.
const groupBy = (labs, field) => {
  const groups = new Map();
  for (const lab of labs) {
    const key = lab[field] || "Not set";
    const g = groups.get(key) || { name: key, labs: 0, experiments: 0, phases: {}, last: "" };
    g.labs += 1;
    g.experiments += lab.experiments || 0;
    g.phases[lab.phase] = (g.phases[lab.phase] || 0) + 1;
    if (lab.lastUpdated > g.last) g.last = lab.lastUpdated;
    groups.set(key, g);
  }
  return [...groups.values()].sort(
    (a, b) => b.labs - a.labs || b.experiments - a.experiments || a.name.localeCompare(b.name)
  );
};

const SUMMARY_TABS = [
  { key: "fy", label: "Financial Year wise summary" },
  { key: "phase", label: "Labs by phase" },
  { key: "institute", label: "Institute-wise hosted summary" },
  { key: "domain", label: "Domain-wise hosted summary" },
];

function DashboardPage({
  page = "summary",
  filters = NO_FILTERS,
  setFilters = () => {},
  onShowLabs = () => {},
  filterSlot = null,
  summaryTab = "fy",
  setSummaryTab = () => {},
  publicView = false,
}) {
  const [labs, setLabs] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    axios
      .get(publicView ? `${PUBLIC_API}/dashboard` : `${SEARCH_API}/dashboard`)
      .then((response) => setLabs(response.data.labs || []))
      .catch((err) => setError((err.response && err.response.data && err.response.data.msg) || "Could not load the dashboard. Try reloading the page."))
      .finally(() => setLoading(false));
  }, [publicView]);

  const shownLabs = React.useMemo(() => filterLabs(labs, filters), [labs, filters]);
  const shownPhases = React.useMemo(
    () => [...new Set(shownLabs.map((l) => l.phase))].sort(comparePhases),
    [shownLabs]
  );

  // Open Labs and Experiments narrowed to one institute, domain or phase, on
  // top of the filters already set.
  // Each change is one value; it becomes the only ticked box of its filter.
  const showLabs = (changes) => {
    const ticked = Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, [String(v ?? "")]]));
    setFilters((f) => ({ ...f, ...ticked }));
    onShowLabs();
  };

  // After a Reported date is saved, show it without reloading the page.
  const updateLab = (repoName, changes) =>
    setLabs((all) => all.map((l) => (l.repoName === repoName ? { ...l, ...changes } : l)));

  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <div className="flex flex-row flex-wrap items-end gap-4 px-6 pt-5 pb-1">
        <div className="flex-1 min-w-[260px]">
          <h1 className="page-h">{page === "labs" ? "Labs and Experiments" : "Summary"}</h1>
          <p className="page-sub">
            {page === "labs"
              ? `Every lab hosted on Virtual Labs${labs.length ? ` (${labs.length})` : ""}. ${publicView ? "" : "Select a lab's experiment count to see its experiments."}`
              : "Labs and experiments hosted on Virtual Labs. Select a phase card or a row to see its labs."}
          </p>
        </div>
      </div>

      {error && <div className="vl-message error mx-6 my-3">{error}</div>}
      {loading && <div className="mx-6 my-6 text-gray-500">Loading the labs...</div>}

      {!loading && !error && filterSlot &&
        createPortal(
          <DashboardFilters labs={labs} filters={filters} setFilters={setFilters} shown={shownLabs.length} side />,
          filterSlot
        )}
      {!loading && !error && (
        // Without the menu slot, or on a narrow screen where the menu shows
        // only icons, the filters stay on the page.
        <div className={`px-6 pt-4 ${filterSlot ? "dash-filters-narrow" : ""}`}>
          <DashboardFilters labs={labs} filters={filters} setFilters={setFilters} shown={shownLabs.length} />
        </div>
      )}
      {!loading && !error && page === "summary" && (
        <Summary labs={shownLabs} phases={shownPhases} showLabs={showLabs} tab={summaryTab} setTab={setSummaryTab} />
      )}
      {!loading && !error && page === "labs" && (
        <DashboardLabs
          labs={labs}
          rows={shownLabs}
          filtered={hasFilters(filters)}
          formatDate={formatDate}
          onLabChanged={updateLab}
          publicView={publicView}
        />
      )}
    </div>
  );
}

// Totals for the labs shown, at the top of the Summary.
const Totals = ({ labs }) => {
  const totalExperiments = labs.reduce((sum, l) => sum + (l.experiments || 0), 0);
  const institutes = new Set(labs.map((l) => l.institute || "Not set")).size;
  const domains = new Set(labs.map((l) => l.domain || "Not set")).size;
  const lastUpdated = labs.reduce((max, l) => (l.lastUpdated > max ? l.lastUpdated : max), "");
  return (
    <section className="dash-tiles" aria-label="Totals">
      <StatTile label="Labs hosted" value={number(labs.length)} />
      <StatTile label="Experiments" value={number(totalExperiments)} />
      <StatTile label="Institutes" value={institutes} />
      <StatTile label="Domains" value={domains} />
      <StatTile label="Last hosting" value={formatDate(lastUpdated)} small />
    </section>
  );
};

// A card per phase for the labs shown; selecting one narrows the lab list to
// that phase.
const PhaseCards = ({ labs, phases, showLabs }) => (
  <section className="vl-section">
        <div className="vl-section-head">
          <h2 className="vl-section-title">Labs by phase</h2>
          <span className="vl-section-note">New phases appear here automatically</span>
        </div>
        <div className="vl-section-body">
        <div className="dash-phase-cards">
          {phases.map((phase) => {
            const inPhase = labs.filter((l) => l.phase === phase);
            const exps = inPhase.reduce((s, l) => s + (l.experiments || 0), 0);
            const share = labs.length ? Math.round((inPhase.length / labs.length) * 100) : 0;
            return (
              <button
                key={phase || "none"}
                className="dash-phase-card"
                onClick={() => showLabs({ phase })}
                title={`Show the ${inPhase.length} labs in ${phaseLabel(phase)}`}
              >
                <span className="dash-phase-name">{phaseLabel(phase)}</span>
                <span className="dash-phase-number">{number(inPhase.length)}</span>
                <span className="dash-phase-unit">labs</span>
                <span className="dash-phase-sub">{number(exps)} experiments</span>
                <span className="dash-bar-track" aria-hidden="true">
                  <span className="dash-bar" style={{ width: `${share}%` }} />
                </span>
                <span className="dash-phase-share">{share}% of all labs</span>
              </button>
            );
          })}
        </div>
        </div>
  </section>
);

const Summary = ({ labs, phases, showLabs, tab, setTab }) => {
  const current = SUMMARY_TABS.some((t) => t.key === tab) ? tab : "fy";
  return (
    <div className="flex flex-col gap-6 px-6 pb-10 pt-4">
      <Totals labs={labs} />

      <div className="summary-tabs" role="tablist" aria-label="Summary">
        {SUMMARY_TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            id={`summary-tab-${t.key}`}
            aria-selected={current === t.key}
            aria-controls="summary-panel"
            className={current === t.key ? "selected" : ""}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id="summary-panel" role="tabpanel" aria-labelledby={`summary-tab-${current}`}>
        {current === "fy" && <FinancialYearTable labs={labs} />}
        {current === "phase" && <PhaseCards labs={labs} phases={phases} showLabs={showLabs} />}
        {current === "institute" && (
          <GroupTable
            title="Institute-wise hosted summary"
            firstColumn="Institute"
            rows={groupBy(labs, "institute")}
            phases={phases}
            totalLabs={labs.length}
            onPick={(name) => showLabs({ institute: name })}
          />
        )}
        {current === "domain" && (
          <GroupTable
            title="Domain-wise hosted summary"
            firstColumn="Domain"
            rows={groupBy(labs, "domain")}
            phases={phases}
            totalLabs={labs.length}
            onPick={(name) => showLabs({ domain: name })}
          />
        )}
      </div>
    </div>
  );
};

// The first year of the summary. Every later year up to the current one is
// listed, so a new row appears by itself each April.
const FIRST_FY = 2009;

// Labs and experiments developed per financial year, by each lab's First
// Hosted Date. Labs without one are counted separately, so the total stays
// equal to the number of hosted labs.
const FinancialYearTable = ({ labs }) => {
  const last = Math.max(currentFyStart(), ...labs.map((l) => fyStart(l.firstHosted) || 0));
  const byYear = new Map();
  let before = { labs: 0, experiments: 0 };
  let missing = { labs: 0, experiments: 0 };
  for (const lab of labs) {
    const start = fyStart(lab.firstHosted);
    const exps = lab.experiments || 0;
    if (start === null) {
      missing.labs += 1;
      missing.experiments += exps;
    } else if (start < FIRST_FY) {
      before.labs += 1;
      before.experiments += exps;
    } else {
      const y = byYear.get(start) || { labs: 0, experiments: 0 };
      y.labs += 1;
      y.experiments += exps;
      byYear.set(start, y);
    }
  }
  const years = [];
  for (let y = FIRST_FY; y <= last; y += 1) years.push(y);
  const totalExperiments = labs.reduce((s, l) => s + (l.experiments || 0), 0);

  return (
    <section className="vl-section">
      <div className="vl-section-head">
        <h2 className="vl-section-title">Financial Year wise summary</h2>
        <span className="vl-section-note">
          By each lab's First Hosted Date (financial year: April to March)
        </span>
      </div>
      <div className="vl-section-body flush vl-table-wrap">
        <table className="w-full text-left users-table dash-table">
          <thead>
            <tr>
              <th className="num">S. No</th>
              <th className="name">Financial Year</th>
              <th className="num">No. of Labs Developed</th>
              <th className="num">No. of Experiments Developed</th>
            </tr>
          </thead>
          <tbody>
            {before.labs > 0 && (
              <tr>
                <td className="num text-gray-500"></td>
                <td className="name text-gray-600">Before April {FIRST_FY}</td>
                <td className="num">{before.labs}</td>
                <td className="num">{number(before.experiments)}</td>
              </tr>
            )}
            {years.map((y, i) => {
              const row = byYear.get(y) || { labs: 0, experiments: 0 };
              return (
                <tr key={y}>
                  <td className="num text-gray-500">{i + 1}</td>
                  <td className="name font-semibold text-gray-800">
                    {fyLabel(y)} <span className="text-gray-500 font-normal">({fyShort(y)})</span>
                  </td>
                  <td className="num">{row.labs ? row.labs : <span className="text-gray-400">0</span>}</td>
                  <td className="num">
                    {row.experiments ? number(row.experiments) : <span className="text-gray-400">0</span>}
                  </td>
                </tr>
              );
            })}
            {missing.labs > 0 && (
              <tr className="fy-missing">
                <td className="num"></td>
                <td className="name">First Hosted Date not recorded yet</td>
                <td className="num">{missing.labs}</td>
                <td className="num">{number(missing.experiments)}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td></td>
              <td className="name">Total</td>
              <td className="num">{labs.length}</td>
              <td className="num">{number(totalExperiments)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
};

const StatTile = ({ label, value, small }) => (
  <div className="dash-tile">
    <span className="dash-tile-label">{label}</span>
    <span className={`dash-tile-value ${small ? "small" : ""}`}>{value}</span>
  </div>
);

const GroupTable = ({ title, firstColumn, rows, phases, totalLabs, onPick }) => {
  const maxLabs = Math.max(1, ...rows.map((r) => r.labs));
  const totals = rows.reduce(
    (t, r) => {
      t.labs += r.labs;
      t.experiments += r.experiments;
      for (const p of phases) t.phases[p] = (t.phases[p] || 0) + (r.phases[p] || 0);
      return t;
    },
    { labs: 0, experiments: 0, phases: {} }
  );
  return (
    <section className="vl-section">
      <div className="vl-section-head">
        <h2 className="vl-section-title">{title}</h2>
        <span className="vl-section-note">Select a row to see its labs</span>
      </div>
      <div className="vl-section-body flush vl-table-wrap">
        <table className="w-full text-left users-table dash-table">
          <thead>
            <tr>
              <th className="num">S. No</th>
              <th className="name">{firstColumn}</th>
              <th>Labs</th>
              <th className="num">Experiments</th>
              {phases.map((p) => (
                <th key={p || "none"} className="num">
                  {phaseLabel(p)}
                </th>
              ))}
              <th>Last hosting</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={r.name}
                className="clickable"
                onClick={() => onPick(r.name)}
                title={`Show the ${r.labs} labs of ${r.name}`}
              >
                <td className="num text-gray-500">{i + 1}</td>
                <td className="name font-semibold text-gray-800">{r.name}</td>
                <td>
                  <span className="flex flex-row items-center justify-center gap-3">
                    <span className="num-cell">{r.labs}</span>
                    <span
                      className="dash-bar-track inline"
                      title={`${r.labs} of ${totalLabs} labs (${Math.round((r.labs / totalLabs) * 100)}%)`}
                    >
                      <span className="dash-bar" style={{ width: `${(r.labs / maxLabs) * 100}%` }} />
                    </span>
                  </span>
                </td>
                <td className="num">{number(r.experiments)}</td>
                {phases.map((p) => (
                  <td key={p || "none"} className="num">
                    {r.phases[p] ? r.phases[p] : <span className="text-gray-400">0</span>}
                  </td>
                ))}
                <td className="text-gray-600 whitespace-nowrap">{formatDate(r.last)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td></td>
              <td className="name">Total</td>
              <td>{totals.labs}</td>
              <td className="num">{number(totals.experiments)}</td>
              {phases.map((p) => (
                <td key={p || "none"} className="num">
                  {totals.phases[p] || 0}
                </td>
              ))}
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
};

export default DashboardPage;
