import React from "react";
import axios from "axios";
import { REPOS_API } from "../../utils/config_data";
import LabRepoForm from "./LabRepoForm";
import { FilterPanel, Facet, TextSearch, DateRange, InMenu, facetOptions, toggleIn } from "../filters/SideFilters";

// Admins only: creates repositories in the GitHub organization through the
// virtual-labs GitHub App. The server builds and checks every name, and
// records every request; this page only collects the details and shows them.

const errorText = (error) =>
  (error.response && error.response.data && error.response.data.msg) ||
  error.message ||
  "Something went wrong. Try again.";

const formatWhen = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

const formatTime = (value) =>
  new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

const minutesUntil = (value) => Math.max(1, Math.ceil((new Date(value).getTime() - Date.now()) / 60000));

// "Limit reached: 30 per person in an hour. You can create 1 more at 2:31 pm
// (in 18 minutes), and all 30 by 3:05 pm."
const limitText = (l) => {
  if (!l) return "";
  if (l.left > 0) return "";
  const person = l.blockedBy === "person";
  const head = person
    ? `Limit reached: ${l.person.limit} repositories per person in an hour.`
    : `Limit reached: ${l.everyone.limit} repositories in an hour for everyone together.`;
  const next = `You can create 1 more at ${formatTime(l.nextAt)} (in ${minutesUntil(l.nextAt)} minute${minutesUntil(l.nextAt) === 1 ? "" : "s"})`;
  const all = person && l.person.allFreeAt ? `, and all ${l.person.limit} by ${formatTime(l.person.allFreeAt)}.` : ".";
  return `${head} ${next}${all}`;
};

const STATUS_LABEL = {
  creating: "Creating",
  created: "Created",
  partial: "Created, with problems",
  failed: "Failed",
};

// One experiment per line, as pasted from the forum issue. Numbering at the
// start of a line ("1.", "2)", "-", "*", "•", and Roman numerals such as
// "IV." or "vii)") and empty lines are left out. Same rule as the server.
const LIST_MARKER = /^\s*(?:[-*\u2022]+\s*|\(?(?:\d{1,3}|(?=[ivx])x{0,2}(?:ix|iv|v?i{0,3}))\s*[.):\]-]\s+)/i;
const parseList = (text) =>
  String(text || "")
    .split(/\r?\n/)
    .map((line) => line.replace(LIST_MARKER, "").trim())
    .filter(Boolean);

// The comment to paste in the forum issue once the repositories exist.
const cellText = (text) => String(text || "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
const DEVELOPMENT_PROCESS = "https://vlead.vlabs.ac.in/development/#development-process";
const buildIssueComment = ({ labName, institute, primary, rows }) => {
  const mention = primary ? `@${primary} ` : "";
  return [
    `${mention}Please find the links for ${cellText(labName)} ${institute} Please follow the [development process](${DEVELOPMENT_PROCESS}) guidelines for developing the experiment.`,
    "",
    "| S. No. | Experiment Name | Repository |",
    "| --- | --- | --- |",
    ...rows.map((r, i) => `| ${i + 1} | ${cellText(r.title)} | ${r.url} |`),
  ].join("\n");
};

const splitHandles = (text) =>
  String(text || "")
    .split(",")
    .map((h) => h.trim().replace(/^@/, ""))
    .filter(Boolean);

// One page, three views:
// - mode "experiment": Onboarding > Experiment repositories
// - mode "lab": Onboarding > Lab repository
// - mode "history": Reports > Repositories created (every request, with
//   GitHub Pages set-up for new experiment repositories)
const PAGE_TEXT = {
  experiment: {
    title: "Experiment repositories",
    sub: (s) =>
      `New experiment repositories in the ${s?.owner || "virtual-labs"} GitHub organization, from ${
        s?.experimentTemplate || "ph3-exp-template"
      }, for a forum request.`,
  },
  lab: {
    title: "Lab repository",
    sub: (s) =>
      `A lab repository in the ${s?.owner || "virtual-labs"} GitHub organization, from ${
        s?.labTemplate || "ph3-lab-template"
      }, with its lab-descriptor.json built from the hosting request.`,
  },
};

// title, intro and footer replace the page's own heading and add a part after
// the form (Host New Lab uses them for its first step).
function CreateRepoPage({ mode = "experiment", onOpenHistory, title, intro, footer, filterSlot }) {
  if (mode === "history") return <RepositoriesCreated filterSlot={filterSlot} />;
  return (
    <OnboardingForm
      kind={mode === "lab" ? "lab" : "experiment"}
      onOpenHistory={onOpenHistory}
      title={title}
      intro={intro}
      footer={footer}
    />
  );
}

function OnboardingForm({ kind, onOpenHistory, title, intro, footer }) {
  const [status, setStatus] = React.useState(null);
  const [options, setOptions] = React.useState({ institutes: [] });
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [created, setCreated] = React.useState(false);
  // Experiment repositories still waiting for GitHub Pages.
  const [requests, setRequests] = React.useState([]);
  const [requestsLoading, setRequestsLoading] = React.useState(kind === "experiment");
  const [done, setDone] = React.useState([]);

  const loadRequests = React.useCallback(async () => {
    if (kind !== "experiment") return;
    const response = await axios.get(`${REPOS_API}/requests`);
    setRequests(response.data.requests || []);
  }, [kind]);

  React.useEffect(() => {
    loadRequests()
      .catch(() => {})
      .finally(() => setRequestsLoading(false));
  }, [loadRequests]);

  React.useEffect(() => {
    (async () => {
      try {
        const [st, o] = await Promise.all([axios.get(`${REPOS_API}/status`), axios.get(`${REPOS_API}/options`)]);
        setStatus(st.data);
        setOptions(o.data);
      } catch (error) {
        setLoadError(errorText(error));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Each creation adds its repository to the waiting list below the form;
  // the full record is in Reports.
  const onCreated = React.useCallback(async () => {
    setCreated(true);
    await loadRequests().catch(() => {});
  }, [loadRequests]);

  const text = PAGE_TEXT[kind];
  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <div className="flex flex-col gap-5 px-6 pt-5 pb-10">
        <div>
          <h1 className="page-h">{title || text.title}</h1>
          <p className="page-sub">{text.sub(status)}</p>
        </div>
        {intro}

        {loadError && (
          <div role="status" className="vl-message error">
            {loadError}
          </div>
        )}

        {status && !status.configured && (
          <div role="status" className="vl-message warn">
            <strong>Repository creation is not set up yet.</strong> The GitHub App's settings are missing on the
            server: {status.missing.join(", ")}. The steps are in docs/deployment.md, under "Create Repo (GitHub App for
            creating repositories)". You can fill in the form, but nothing can be created until then.
          </div>
        )}

        {kind === "experiment" && !loading && <ExperimentForm status={status} options={options} onCreated={onCreated} />}
        {kind === "lab" && !loading && <LabRepoForm status={status} onCreated={onCreated} />}

        {footer}

        {kind === "experiment" && (
          <div className="flex flex-col gap-3">
            {done.length > 0 && (
              <div role="status" className="vl-message ok">
                GitHub Pages set up for {done.join(", ")}. {done.length > 1 ? "They are" : "It is"} now listed only in{" "}
                <button type="button" className="table-link" onClick={onOpenHistory}>
                  Reports › Onboarding History
                </button>
                .
              </div>
            )}
            <History
              title="Waiting for GitHub Pages"
              requests={requests.filter(waitingForPages)}
              loading={requestsLoading}
              onChanged={loadRequests}
              onPagesDone={(r) => setDone((d) => (d.includes(r.repoName) ? d : [...d, r.repoName]))}
              emptyText="No repositories are waiting for GitHub Pages. Repositories you create appear here until their Pages is set up."
              className=""
            />
          </div>
        )}

        {(created || kind === "experiment") && (
          <p className="repo-hint">
            {kind === "experiment"
              ? "GitHub Actions makes a new repository's gh-pages branch a few minutes after it is created; then select Set up Pages above. Every repository created is listed in "
              : "Every repository created is listed in "}
            <button type="button" className="table-link" onClick={onOpenHistory}>
              Reports › Onboarding History
            </button>
            .
          </p>
        )}
      </div>
    </div>
  );
}

// Onboarding History filters (in the left menu).
const NO_HISTORY_FILTERS = { search: "", kind: [], institute: [], status: [], pages: [], requestedBy: [], from: "", to: "" };

const KIND_LABEL = { experiment: "Experiment repository", lab: "Lab repository" };
const PAGES_LABEL = { on: "Set up", waiting: "Waiting", none: "Not applicable" };
const pagesOf = (r) => (r.pagesUrl ? "on" : waitingForPages(r) ? "waiting" : "none");
const dayOf = (r) => (r.createdAt ? new Date(r.createdAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "");

const HISTORY_FACETS = [
  { key: "kind", title: "Type", plural: "types", value: (r) => r.kind, label: (v) => KIND_LABEL[v] || v },
  { key: "institute", title: "Institute", plural: "institutes", value: (r) => r.institute || "" },
  { key: "status", title: "Status", plural: "statuses", value: (r) => r.status, label: (v) => STATUS_LABEL[v] || v },
  { key: "pages", title: "GitHub Pages", plural: "options", value: pagesOf, label: (v) => PAGES_LABEL[v] },
  { key: "requestedBy", title: "Requested by", plural: "people", value: (r) => r.requestedBy || "" },
];

const historyActive = (f) =>
  (f.search.trim() ? 1 : 0) + HISTORY_FACETS.reduce((n, c) => n + f[c.key].length, 0) + (f.from || f.to ? 1 : 0);

const filterHistory = (rows, f, skip = null) => {
  const q = f.search.trim().toLowerCase();
  return rows.filter((r) => {
    for (const c of HISTORY_FACETS) {
      if (c.key !== skip && f[c.key].length && !f[c.key].includes(c.value(r))) return false;
    }
    const day = dayOf(r);
    if (f.from && (!day || day < f.from)) return false;
    if (f.to && (!day || day > f.to)) return false;
    if (q) {
      const text = [r.repoName, r.title, r.labName, r.institute, r.baseUrl, r.issueUrl, ...(r.developers || [])].join(" ").toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });
};

const HistoryFilters = ({ side, rows, shown, filters, setFilters }) => {
  const active = historyActive(filters);
  return (
    <FilterPanel
      side={side}
      active={active}
      countText={active ? `Showing ${shown} of ${rows.length} requests` : `All ${rows.length} requests`}
      onClear={() => setFilters(NO_HISTORY_FILTERS)}
    >
      <TextSearch
        value={filters.search}
        onChange={(search) => setFilters((f) => ({ ...f, search }))}
        placeholder="Search repositories"
        label="Search repository, experiment, lab, issue or developer"
      />
      {HISTORY_FACETS.map((c) => (
        <Facet
          key={c.key}
          title={c.title}
          plural={c.plural}
          selected={filters[c.key]}
          onToggle={(value) => setFilters((f) => ({ ...f, [c.key]: toggleIn(f[c.key], value) }))}
          options={facetOptions(rows, filterHistory(rows, filters, c.key), c.value, c.label)}
        />
      ))}
      <DateRange
        title="Requested on"
        from={filters.from}
        to={filters.to}
        onChange={(range) => setFilters((f) => ({ ...f, ...range }))}
      />
    </FilterPanel>
  );
};

function RepositoriesCreated({ filterSlot = null }) {
  const [history, setHistory] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [filters, setFilters] = React.useState(NO_HISTORY_FILTERS);

  const loadHistory = React.useCallback(async () => {
    const response = await axios.get(`${REPOS_API}/requests`);
    setHistory(response.data.requests || []);
  }, []);

  React.useEffect(() => {
    loadHistory()
      .catch((error) => setLoadError(errorText(error)))
      .finally(() => setLoading(false));
  }, [loadHistory]);

  const shown = React.useMemo(() => filterHistory(history, filters), [history, filters]);

  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <div className="flex flex-col gap-2 px-6 pt-5">
        <h1 className="page-h">Onboarding History</h1>
        <p className="page-sub">
          Every experiment and lab repository requested from this app, newest first, including failed attempts.
        </p>
        {loadError && (
          <div role="status" className="vl-message error">
            {loadError}
          </div>
        )}
        <InMenu
          slot={filterSlot}
          render={(side) => <HistoryFilters side={side} rows={history} shown={shown.length} filters={filters} setFilters={setFilters} />}
        />
      </div>
      <History
        requests={shown}
        loading={loading}
        onChanged={loadHistory}
        emptyText={history.length ? "No repositories match these filters." : undefined}
      />
    </div>
  );
}

const ROW_LABEL = {
  waiting: "Waiting",
  creating: "Creating…",
  created: "Created",
  partial: "Created, with problems",
  failed: "Failed",
};

function ExperimentForm({ status, options, onCreated }) {
  const [issueUrl, setIssueUrl] = React.useState("");
  const [institute, setInstitute] = React.useState("");
  const [labName, setLabName] = React.useState("");
  const [topics, setTopics] = React.useState("");
  const [primary, setPrimary] = React.useState("");
  const [secondary, setSecondary] = React.useState("");
  const [listText, setListText] = React.useState("");
  const [rows, setRows] = React.useState([]);
  const [topicList, setTopicList] = React.useState(null);
  const [topicsProblem, setTopicsProblem] = React.useState("");
  const [people, setPeople] = React.useState({});
  const [checking, setChecking] = React.useState(false);
  const [checkError, setCheckError] = React.useState("");
  const [running, setRunning] = React.useState(false);
  const [message, setMessage] = React.useState(null);
  const [limits, setLimits] = React.useState(null);
  const [draft, setDraft] = React.useState("");
  const [copied, setCopied] = React.useState("");

  const loadLimits = React.useCallback(async () => {
    try {
      const response = await axios.get(`${REPOS_API}/limits`);
      setLimits(response.data);
      return response.data;
    } catch (error) {
      return null;
    }
  }, []);

  React.useEffect(() => {
    loadLimits();
    // Keep the count and the waiting time current while the page is open.
    const timer = setInterval(loadLimits, 60000);
    return () => clearInterval(timer);
  }, [loadLimits]);

  const owner = status?.owner || "virtual-labs";
  const maxList = status?.limits?.perList || 20;
  const handles = [...splitHandles(primary), ...splitHandles(secondary)];
  const locked = running;

  // Checks every row with the server: name, description, repeats, and
  // whether the name is free. Rows already created are kept as they are.
  const checkList = React.useCallback(
    async (currentRows) => {
      const pending = currentRows.filter((r) => !["created", "partial"].includes(r.state));
      if (!institute || !labName.trim() || pending.length === 0) return;
      setChecking(true);
      setCheckError("");
      try {
        const response = await axios.post(`${REPOS_API}/experiments/check`, {
          institute,
          labName,
          topics,
          experiments: pending.map((r) => ({ title: r.title, shortName: r.shortEdited ? r.shortName : "" })),
        });
        const results = response.data.rows;
        setTopicList(response.data.topics);
        setTopicsProblem(response.data.topicsProblem || "");
        setRows((prev) => {
          let k = 0;
          return prev.map((r) => {
            if (["created", "partial"].includes(r.state)) return r;
            const c = results[k++] || {};
            return {
              ...r,
              check: c,
              shortName: r.shortEdited ? r.shortName : c.shortName || r.shortName,
              state: r.state === "failed" ? "failed" : "waiting",
            };
          });
        });
      } catch (error) {
        setCheckError(errorText(error));
      } finally {
        setChecking(false);
      }
    },
    [institute, labName, topics]
  );

  const readList = () => {
    const titles = parseList(listText);
    setMessage(null);
    if (titles.length > maxList) {
      setCheckError(`One list can have at most ${maxList} experiments. This one has ${titles.length}.`);
      return;
    }
    const next = titles.map((title, i) => {
      const old = rows.find((r) => r.title === title);
      return old && !["created", "partial"].includes(old.state)
        ? old
        : { key: `${Date.now()}-${i}`, title, shortName: "", shortEdited: false, check: null, state: "waiting" };
    });
    setRows(next);
    checkList(next);
    loadLimits();
  };

  // Re-check after a short name is edited, or the institute, lab name or
  // topics change.
  const firstRun = React.useRef(true);
  const editKey = rows.map((r) => (r.shortEdited ? r.shortName : "")).join("|");
  React.useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return undefined;
    }
    if (rows.length === 0 || running) return undefined;
    const timer = setTimeout(() => checkList(rows), 600);
    return () => clearTimeout(timer);
  }, [editKey, institute, labName, topics]); // eslint-disable-line react-hooks/exhaustive-deps

  const editShort = (key, value) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, shortName: value.toLowerCase(), shortEdited: true, check: null } : r))
    );

  const removeRow = (key) => setRows((prev) => prev.filter((r) => r.key !== key));

  const checkPeople = async () => {
    const found = {};
    for (const login of handles) {
      try {
        const response = await axios.get(`${REPOS_API}/developers/${encodeURIComponent(login)}`);
        found[login.toLowerCase()] = { ok: true, ...response.data.person };
      } catch (error) {
        found[login.toLowerCase()] = { ok: false, problem: errorText(error) };
      }
    }
    setPeople(found);
  };

  const peopleReady = handles.every((h) => people[h.toLowerCase()] && people[h.toLowerCase()].ok);
  const ready = (r) => r.check && r.check.valid && r.check.available && ["waiting", "failed"].includes(r.state);
  const toCreate = rows.filter(ready);
  const blocked = rows.filter((r) => !["created", "partial"].includes(r.state) && !ready(r));
  const issueOk = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/\d+/.test(issueUrl.trim());
  const canCreate =
    status?.configured &&
    issueOk &&
    institute &&
    labName.trim() &&
    !topicsProblem &&
    peopleReady &&
    toCreate.length > 0 &&
    !checking &&
    !running;

  const setRow = (key, patch) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const createAll = async () => {
    if (!canCreate) return;
    const lines = [
      `Create ${toCreate.length} repositor${toCreate.length === 1 ? "y" : "ies"} in ${owner}?`,
      "",
      ...toCreate.slice(0, 20).map((r) => `  ${r.check.repoName}`),
      "",
      `From the template: ${status.experimentTemplate}, public, branches ${status.branches.join(", ")}`,
      `Topics: ${topicList && topicList.length ? topicList.join(", ") : "none"}`,
      handles.length ? `Invite with write access: ${handles.join(", ")}` : "No developers invited",
      blocked.length ? `${blocked.length} row(s) with problems will be skipped.` : "",
      "",
      "Repositories cannot be deleted from this app.",
    ].filter((line, i, all) => line !== "" || all[i - 1] !== "");
    if (!window.confirm(lines.join("\n"))) return;

    setRunning(true);
    setMessage(null);
    let made = 0;
    let stopped = "";
    const results = {};
    for (const r of toCreate) {
      setRow(r.key, { state: "creating", note: "" });
      try {
        const response = await axios.post(`${REPOS_API}/experiments`, {
          title: r.title,
          shortName: r.shortEdited ? r.shortName : "",
          institute,
          labName,
          topics,
          developers: handles,
          issueUrl,
        });
        const saved = response.data.request;
        setRow(r.key, { state: saved.status, note: saved.error || "", url: saved.repoUrl });
        results[r.key] = { ...r, state: saved.status, url: saved.repoUrl };
        made += 1;
      } catch (error) {
        const code = error.response && error.response.status;
        setRow(r.key, { state: "failed", note: errorText(error) });
        // Stop the list if the limit is reached or the App is not set up.
        if (code === 429 || code === 503) {
          stopped = errorText(error);
          break;
        }
      }
    }
    setRunning(false);
    onCreated().catch(() => {});
    const now = await loadLimits();
    // Every repository of this list that exists now, in list order.
    const done = rows
      .map((x) => results[x.key] || x)
      .filter((x) => ["created", "partial"].includes(x.state) && x.url);
    setDraft(done.length ? buildIssueComment({ labName, institute, primary: splitHandles(primary)[0], rows: done }) : "");
    setCopied("");
    setMessage({
      type: stopped ? "error" : made === toCreate.length ? "ok" : "warn",
      text: stopped
        ? `Stopped after ${made} of ${toCreate.length}. ${limitText(now) || stopped}`
        : made === toCreate.length
        ? `All ${made} created.`
        : `${made} of ${toCreate.length} created. Rows that failed show why; check them again to retry.`,
    });
  };

  // Copies the draft. The copy must happen before the issue tab opens:
  // the browser only lets a page copy while it has the focus, and the new
  // tab takes it away.
  const copyText = async (text) => {
    // 1. The old way works straight away, inside the click.
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      if (ok) return true;
    } catch (error) {
      // fall through to the clipboard API
    }
    // 2. The clipboard API.
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      return false;
    }
  };

  const copyDraft = async (andOpen) => {
    const ok = await copyText(draft);
    if (!ok) {
      setCopied("Could not copy by itself: select the text above and copy it (Ctrl+C), then open the issue from the link.");
      return;
    }
    if (!andOpen) {
      setCopied("Copied.");
      return;
    }
    const tab = window.open(issueUrl.trim(), "_blank");
    if (tab) tab.opener = null; // the issue page gets no handle back to this app
    setCopied(
      tab
        ? "Copied. Paste it in the comment box on the issue (Ctrl+V), check it, then choose Comment."
        : "Copied, but the issue did not open: allow pop-ups for this site, or open it from the link."
    );
  };

  // Clears everything, ready for the next forum request.
  const clearAll = () => {
    setIssueUrl("");
    setInstitute("");
    setLabName("");
    setTopics("");
    setPrimary("");
    setSecondary("");
    setPeople({});
    setListText("");
    setRows([]);
    setTopicList(null);
    setTopicsProblem("");
    setCheckError("");
    setMessage(null);
    setDraft("");
    setCopied("");
  };

  const exampleDescription = `This experiment belongs to ${labName.trim() || "<Lab Name>"} . Full Name: <Experiment Name>`;

  return (
    <>
      <section className="vl-section">
        <div className="vl-section-head">
          <h2 className="vl-section-title">New experiment repositories</h2>
          <span className="vl-section-note">
            Up to {maxList} in one list
            {limits && ` · you can create ${limits.left} more this hour`}
          </span>
        </div>
        <div className="vl-section-body repo-form">
          <div className="repo-fields">
            <label className="flex flex-col gap-1 filter-label repo-wide">
              Forum issue link
              <input
                className="filter-input"
                placeholder="https://github.com/virtual-labs/engineers-forum/issues/1235"
                value={issueUrl}
                onChange={(e) => setIssueUrl(e.target.value)}
                disabled={locked}
                spellCheck="false"
                autoComplete="off"
              />
            </label>
            <label className="flex flex-col gap-1 filter-label">
              Institute
              <select className="filter-input" value={institute} onChange={(e) => setInstitute(e.target.value)} disabled={locked}>
                <option value="">Choose…</option>
                {options.institutes.map((i) => (
                  <option key={i.code} value={i.code}>
                    {i.code} — {i.name}
                    {i.suffix !== i.code.toLowerCase() ? ` (names end in -${i.suffix})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 filter-label">
              Lab Name
              <input
                className="filter-input"
                placeholder="e.g. Data Structures Lab"
                value={labName}
                maxLength={150}
                onChange={(e) => setLabName(e.target.value)}
                disabled={locked}
                autoComplete="off"
              />
            </label>
            <label className="flex flex-col gap-1 filter-label repo-wide">
              Topics
              <input
                className="filter-input"
                placeholder="e.g. iitk, phase-4"
                value={topics}
                onChange={(e) => setTopics(e.target.value)}
                disabled={locked}
                spellCheck="false"
                autoComplete="off"
              />
              <span className="repo-hint">Separate with commas. The same topics go on every repository in the list.</span>
            </label>
            <label className="flex flex-col gap-1 filter-label">
              Primary GitHub handle
              <input
                className="filter-input"
                placeholder="e.g. octocat"
                value={primary}
                onChange={(e) => {
                  setPrimary(e.target.value);
                  setPeople({});
                }}
                onBlur={checkPeople}
                disabled={locked}
                spellCheck="false"
                autoComplete="off"
              />
            </label>
            <label className="flex flex-col gap-1 filter-label">
              Secondary GitHub handle(s)
              <input
                className="filter-input"
                placeholder="Separate several with commas"
                value={secondary}
                onChange={(e) => {
                  setSecondary(e.target.value);
                  setPeople({});
                }}
                onBlur={checkPeople}
                disabled={locked}
                spellCheck="false"
                autoComplete="off"
              />
            </label>
            {handles.length > 0 && (
              <div className="repo-wide repo-people">
                {handles.map((h) => {
                  const p = people[h.toLowerCase()];
                  return (
                    <span key={h} className={`repo-chip ${p ? (p.ok ? "good" : "bad") : ""}`} title={p && !p.ok ? p.problem : undefined}>
                      {p && p.ok && p.avatarUrl && <img src={p.avatarUrl} alt="" />}
                      {h}
                      {p ? (p.ok ? (p.name ? ` — ${p.name}` : "") : " — not found") : " — checking…"}
                    </span>
                  );
                })}
                <span className="repo-hint">Everyone listed is invited with write access to every repository.</span>
              </div>
            )}
            <label className="flex flex-col gap-1 filter-label repo-wide">
              Experiment names, one per line
              <textarea
                className="filter-input repo-list"
                rows={8}
                placeholder={"Bubble Sort\nMerge Sort\nQuick Sort"}
                value={listText}
                onChange={(e) => setListText(e.target.value)}
                disabled={locked}
              />
              <span className="repo-hint">Paste the list from the issue. Numbers (1., I., IV.) and bullets at the start of a line are left out. Each name is shortened to two or three words; you can change it in the table.</span>
            </label>
            <div className="repo-wide flex flex-row gap-2">
              <button
                type="button"
                className="btn-p"
                onClick={readList}
                disabled={locked || checking || !institute || !labName.trim() || !listText.trim()}
              >
                {checking ? "Checking…" : rows.length ? "Check the list again" : "Check the list"}
              </button>
              {rows.length > 0 && (
                <button type="button" className="users-secondary-button" onClick={clearAll} disabled={locked}>
                  Start a new list
                </button>
              )}
            </div>
          </div>

          <div className="repo-preview" aria-live="polite">
            <div className="repo-preview-name">What every repository gets</div>
            <dl className="repo-facts">
              <dt>Name</dt>
              <dd className="repo-mono">
                {owner}/exp-&lt;short-name&gt;-
                {options.institutes.find((i) => i.code === institute)?.suffix || "<institute>"}
              </dd>
              <dt>Description</dt>
              <dd>{exampleDescription}</dd>
              <dt>Topics</dt>
              <dd>
                {topicsProblem ? (
                  <span className="repo-bad">{topicsProblem}</span>
                ) : topicList && topicList.length ? (
                  topicList.map((t) => (
                    <span key={t} className="repo-topic">
                      {t}
                    </span>
                  ))
                ) : (
                  <span className="repo-muted">{topics.trim() ? "Shown after the check" : "None"}</span>
                )}
              </dd>
              <dt>Template</dt>
              <dd className="repo-mono">{status?.experimentTemplate || "ph3-exp-template"}</dd>
              <dt>Branches</dt>
              <dd className="repo-mono">{(status?.branches || ["main", "dev", "testing"]).join(", ")}</dd>
              <dt>Visibility</dt>
              <dd>Public</dd>
              <dt>Developers</dt>
              <dd>{handles.length ? `${handles.join(", ")} (write)` : "None"}</dd>
            </dl>
            {!issueOk && issueUrl.trim() && <span className="repo-bad">The issue link must be a GitHub issue address.</span>}
          </div>
        </div>
      </section>

      {checkError && (
        <div role="status" className="vl-message error">
          {checkError}
        </div>
      )}

      {rows.length > 0 && (
        <section className="vl-section">
          <div className="vl-section-head">
            <h2 className="vl-section-title">
              Repositories to create <span className="vl-section-note">({rows.length})</span>
            </h2>
            <button type="button" className="btn-p" onClick={createAll} disabled={!canCreate}>
              {running ? "Creating…" : `Create ${toCreate.length} repositor${toCreate.length === 1 ? "y" : "ies"}`}
            </button>
          </div>
          {limits && !running && toCreate.length > 0 && toCreate.length > limits.left && (
            <div className="vl-message warn repo-limit-note" role="status">
              {limits.left === 0
                ? limitText(limits)
                : `Only ${limits.left} of these ${toCreate.length} can be created now (${limits.blockedBy === "everyone" || limits.everyone.left < limits.person.left ? `${limits.everyone.limit} in an hour for everyone together` : `${limits.person.limit} per person in an hour`}). The rest stop at the limit and can be created later.`}
            </div>
          )}
          <div className="vl-section-body flush vl-table-wrap">
            <table className="w-full text-left users-table repo-rows">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Experiment</th>
                  <th>Short name</th>
                  <th>Repository</th>
                  <th>Status</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const done = ["created", "partial"].includes(r.state);
                  const c = r.check;
                  const problem = r.note || (c && (c.problem || (!c.valid ? "Fix this row" : "")));
                  return (
                    <tr key={r.key}>
                      <td className="text-gray-500">{i + 1}</td>
                      <td>{r.title}</td>
                      <td>
                        <input
                          className="filter-input repo-mono repo-short"
                          value={r.shortName}
                          maxLength={60}
                          onChange={(e) => editShort(r.key, e.target.value)}
                          disabled={locked || done}
                          aria-label={`Short name for ${r.title}`}
                          spellCheck="false"
                        />
                      </td>
                      <td className="repo-mono whitespace-nowrap">
                        {r.url ? (
                          <a className="table-link" href={r.url} target="_blank" rel="noreferrer">
                            {c?.repoName || r.url.split("/").pop()}
                          </a>
                        ) : (
                          c?.repoName || ""
                        )}
                      </td>
                      <td>
                        {r.state !== "waiting" ? (
                          <span className={`users-status repo-status ${r.state}`}>{ROW_LABEL[r.state]}</span>
                        ) : checking || !c ? (
                          <span className="repo-muted">Checking…</span>
                        ) : c.valid && c.available ? (
                          <span className="repo-good">Name is free</span>
                        ) : null}
                        {problem && r.state !== "creating" && <div className={r.state === "partial" ? "repo-error-text" : "repo-bad"}>{problem}</div>}
                      </td>
                      <td>
                        {!done && !locked && (
                          <button type="button" className="link-button" onClick={() => removeRow(r.key)}>
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {message && (
        <div role="status" className={`vl-message ${message.type}`}>
          {message.text}
        </div>
      )}

      {draft && (
        <section className="vl-section">
          <div className="vl-section-head">
            <h2 className="vl-section-title">
              Comment for the issue <span className="vl-section-note">(draft, not posted)</span>
            </h2>
          </div>
          <div className="vl-section-body flex flex-col gap-3">
            <p className="repo-hint repo-hint-big">
              Check and edit the draft here. Nothing is posted by the app: copy it, then paste it in the issue's comment
              box and choose <strong>Comment</strong> yourself.
            </p>
            <textarea
              className="filter-input repo-list repo-mono"
              rows={Math.min(14, draft.split("\n").length + 1)}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Comment for the issue"
            />
            <div className="flex flex-row flex-wrap items-center gap-2">
              <button type="button" className="btn-p" onClick={() => copyDraft(true)}>
                Copy and open the issue
              </button>
              <button type="button" className="users-secondary-button" onClick={() => copyDraft(false)}>
                Copy only
              </button>
              <a className="table-link" href={issueUrl.trim()} target="_blank" rel="noreferrer">
                {issueUrl.trim().replace("https://github.com/", "")}
              </a>
            </div>
            {copied && (
              <div role="status" className="vl-message ok">
                {copied}
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}

// The table of requests. Reports shows every request; Onboard Lab shows only
// the experiment repositories still waiting for GitHub Pages (pending), and a
// row leaves it once its Pages is set up.
const waitingForPages = (r) => r.kind === "experiment" && ["created", "partial"].includes(r.status) && !r.pagesUrl;

function History({ requests, loading, onChanged, title = "Created from this app", emptyText, onPagesDone, className = "mx-6 mt-5 mb-10" }) {
  const [pages, setPages] = React.useState({});
  const [busyAll, setBusyAll] = React.useState(false);

  const waiting = requests.filter(waitingForPages);

  const setupOne = async (r) => {
    setPages((p) => ({ ...p, [r.id]: { busy: true } }));
    try {
      const response = await axios.post(`${REPOS_API}/requests/${r.id}/pages`);
      const text = response.data.warning || (response.data.already ? "Pages was already on" : "Pages switched on");
      setPages((p) => ({ ...p, [r.id]: { ok: true, text } }));
      if (onPagesDone) onPagesDone(r, text);
      return true;
    } catch (error) {
      setPages((p) => ({ ...p, [r.id]: { ok: false, text: errorText(error) } }));
      return false;
    }
  };

  const setupAll = async () => {
    setBusyAll(true);
    for (const r of waiting) {
      // eslint-disable-next-line no-await-in-loop
      await setupOne(r);
    }
    setBusyAll(false);
    onChanged().catch(() => {});
  };

  return (
    <section className={`vl-section ${className}`}>
      <div className="vl-section-head">
        <h2 className="vl-section-title">
          {title} <span className="vl-section-note">({requests.length})</span>
        </h2>
        {waiting.length > 0 && (
          <button type="button" className="btn-p" onClick={setupAll} disabled={busyAll}>
            {busyAll ? "Setting up Pages…" : `Set up Pages for ${waiting.length} waiting`}
          </button>
        )}
      </div>
      <div className="vl-section-body flush vl-table-wrap">
        <table className="w-full text-left users-table repo-history">
          <thead>
            <tr>
              <th>When</th>
              <th>Repository</th>
              <th>Experiment and lab</th>
              <th>Developers</th>
              <th>Status and Pages</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={5} className="text-gray-500">Loading…</td>
              </tr>
            )}
            {!loading && requests.length === 0 && (
              <tr>
                <td colSpan={5} className="text-gray-500">{emptyText || "No repositories have been created from this app yet."}</td>
              </tr>
            )}
            {requests.map((r) => {
              const p = pages[r.id];
              const canPages = r.kind === "experiment" && ["created", "partial"].includes(r.status);
              return (
                <tr key={r.id}>
                  <td className="text-gray-600 whitespace-nowrap">
                    {formatWhen(r.createdAt)}
                    <div className="repo-small">
                      by {r.requestedBy}
                      {r.issueUrl && (
                        <>
                          {" · "}
                          <a className="table-link" href={r.issueUrl} target="_blank" rel="noreferrer">
                            issue #{r.issueUrl.split("/").pop()}
                          </a>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="repo-mono whitespace-nowrap">
                    {r.repoUrl ? (
                      <a className="table-link" href={r.repoUrl} target="_blank" rel="noreferrer">
                        {r.repoName}
                      </a>
                    ) : (
                      r.repoName
                    )}
                  </td>
                  <td className="repo-exp-cell">
                    {r.title}
                    <span className="text-gray-500"> · {r.institute}</span>
                    {r.kind === "lab" ? (
                      <div className="repo-small text-gray-500">Lab repository · {r.baseUrl}</div>
                    ) : (
                      r.labName && <div className="repo-small text-gray-500">{r.labName}</div>
                    )}
                  </td>
                  <td className="text-gray-600 whitespace-nowrap">
                    {(r.developers || []).map((d) => (
                      <div key={d}>{d}</div>
                    ))}
                  </td>
                  <td>
                    <span className={`users-status repo-status ${r.status}`} title={r.error || undefined}>
                      {STATUS_LABEL[r.status] || r.status}
                    </span>
                    {r.error && <div className="repo-error-text">{r.error}</div>}
                    <div className="repo-pages-line">
                    {r.pagesUrl ? (
                      <a className="table-link" href={r.pagesUrl} target="_blank" rel="noreferrer">
                        Open site ↗
                      </a>
                    ) : canPages ? (
                      <button
                        type="button"
                        className="users-secondary-button repo-pages-button"
                        onClick={async () => {
                          if (await setupOne(r)) onChanged().catch(() => {});
                        }}
                        disabled={(p && p.busy) || busyAll}
                      >
                        {p && p.busy ? "Setting up…" : "Set up Pages"}
                      </button>
                    ) : (
                      ""
                    )}
                    </div>
                    {p && p.text && <div className={p.ok ? "repo-good repo-small" : "repo-error-text"}>{p.text}</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default CreateRepoPage;
