import React from "react";
import axios from "axios";
import { REPOS_API } from "../../utils/config_data";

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

const STATUS_LABEL = {
  creating: "Creating",
  created: "Created",
  partial: "Created, with problems",
  failed: "Failed",
};

// Same rule as the server, so the short name field can show what will be used.
const toShortName = (text, suffix) =>
  String(text || "")
    .slice(0, 200)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "")
    .replace(/^exp(?:-|$)/, "")
    .replace(suffix ? new RegExp(`(?:^|-)${suffix}$`) : /$^/, "");

function CreateRepoPage() {
  const [kind, setKind] = React.useState("experiment");
  const [status, setStatus] = React.useState(null);
  const [options, setOptions] = React.useState({ institutes: [], labs: [] });
  const [history, setHistory] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");

  const loadHistory = React.useCallback(async () => {
    const response = await axios.get(`${REPOS_API}/requests`);
    setHistory(response.data.requests || []);
  }, []);

  React.useEffect(() => {
    (async () => {
      try {
        const [s, o] = await Promise.all([
          axios.get(`${REPOS_API}/status`),
          axios.get(`${REPOS_API}/options`),
        ]);
        setStatus(s.data);
        setOptions(o.data);
        await loadHistory();
      } catch (error) {
        setLoadError(errorText(error));
      } finally {
        setLoading(false);
      }
    })();
  }, [loadHistory]);

  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <div className="flex flex-col gap-5 px-6 pt-5">
        <div>
          <h1 className="page-h">Create Repo</h1>
          <p className="page-sub">
            New repositories in the {status?.owner || "virtual-labs"} GitHub organization, made from the
            Virtual Labs templates.
          </p>
        </div>

        <div className="repo-kinds" role="tablist" aria-label="Kind of repository">
          <button
            role="tab"
            aria-selected={kind === "experiment"}
            className={`repo-kind ${kind === "experiment" ? "on" : ""}`}
            onClick={() => setKind("experiment")}
          >
            <span className="repo-kind-title">Experiment repository</span>
            <span className="repo-kind-sub">One experiment, from {status?.experimentTemplate || "ph3-exp-template"}</span>
          </button>
          <button
            role="tab"
            aria-selected={kind === "lab"}
            className={`repo-kind ${kind === "lab" ? "on" : ""}`}
            onClick={() => setKind("lab")}
          >
            <span className="repo-kind-title">
              Lab repository <span className="nav-badge">Coming next</span>
            </span>
            <span className="repo-kind-sub">A whole lab, with its experiments listed</span>
          </button>
        </div>

        {loadError && (
          <div role="status" className="vl-message error">
            {loadError}
          </div>
        )}

        {status && !status.configured && (
          <div role="status" className="vl-message warn">
            <strong>Repository creation is not set up yet.</strong> The GitHub App's settings are missing on the
            server: {status.missing.join(", ")}. The steps are in docs/deployment.md, under "GitHub App for creating
            repositories". You can fill in the form, but nothing can be created until then.
          </div>
        )}

        {kind === "experiment" && !loading && (
          <ExperimentForm
            status={status}
            options={options}
            onCreated={loadHistory}
          />
        )}

        {kind === "lab" && (
          <section className="vl-section">
            <div className="vl-section-head">
              <h2 className="vl-section-title">Lab repository</h2>
            </div>
            <div className="vl-section-body text-gray-600">
              Creating lab repositories comes next, once its details are agreed.
            </div>
          </section>
        )}
      </div>

      <History requests={history} loading={loading} />
    </div>
  );
}

function ExperimentForm({ status, options, onCreated }) {
  const [title, setTitle] = React.useState("");
  const [institute, setInstitute] = React.useState("");
  const [shortName, setShortName] = React.useState("");
  const [shortEdited, setShortEdited] = React.useState(false);
  const [labId, setLabId] = React.useState("");
  const [developer, setDeveloper] = React.useState("");
  const [person, setPerson] = React.useState(null);
  const [personError, setPersonError] = React.useState("");
  const [checking, setChecking] = React.useState(false);
  const [check, setCheck] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState(null);

  const inst = options.institutes.find((i) => i.code === institute);
  const autoShort = toShortName(title, inst?.suffix);
  const short = shortEdited ? shortName : autoShort;
  const labs = options.labs.filter((l) => !institute || l.institute === institute);
  const owner = status?.owner || "virtual-labs";

  // Ask the server for the exact name, and whether it is free, as the user types.
  React.useEffect(() => {
    setCheck(null);
    if (!title.trim() || !institute) return undefined;
    const timer = setTimeout(async () => {
      setChecking(true);
      try {
        const response = await axios.get(`${REPOS_API}/experiments/check`, {
          params: { title, institute, shortName: shortEdited ? shortName : "" },
        });
        setCheck(response.data);
      } catch (error) {
        setCheck({ valid: false, problem: errorText(error), offline: true });
      } finally {
        setChecking(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [title, institute, shortName, shortEdited]);

  React.useEffect(() => {
    if (labId && !labs.some((l) => String(l.id) === String(labId))) setLabId("");
  }, [institute]); // eslint-disable-line react-hooks/exhaustive-deps

  const checkPerson = async () => {
    const login = developer.trim().replace(/^@/, "");
    setPerson(null);
    setPersonError("");
    if (!login) return;
    try {
      const response = await axios.get(`${REPOS_API}/developers/${encodeURIComponent(login)}`);
      setPerson(response.data.person);
    } catch (error) {
      setPersonError(errorText(error));
    }
  };

  const devLogin = developer.trim().replace(/^@/, "");
  const devReady = !devLogin || (person && person.login.toLowerCase() === devLogin.toLowerCase());
  const canCreate =
    status?.configured && check?.valid && check?.available && devReady && !busy && !checking;

  const reset = () => {
    setTitle("");
    setShortName("");
    setShortEdited(false);
    setLabId("");
    setDeveloper("");
    setPerson(null);
    setCheck(null);
  };

  const create = async (e) => {
    e.preventDefault();
    if (!canCreate) return;
    const lines = [
      `Create ${owner}/${check.repoName}?`,
      "",
      `From the template: ${status.experimentTemplate}`,
      `Branches: ${status.branches.join(", ")}`,
      "Visibility: public",
      person ? `Invite ${person.login} with write access` : "No developer invited",
      "",
      "A repository cannot be deleted from this app.",
    ];
    if (!window.confirm(lines.join("\n"))) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await axios.post(`${REPOS_API}/experiments`, {
        title,
        institute,
        shortName: shortEdited ? shortName : "",
        labId: labId || null,
        developer: person ? person.login : "",
      });
      const r = response.data.request;
      setMessage({
        type: r.status === "created" ? "ok" : "warn",
        text:
          r.status === "created"
            ? `${r.repoName} was created.`
            : `${r.repoName} was created, but something did not finish: ${r.error}`,
        url: r.repoUrl,
      });
      reset();
    } catch (error) {
      setMessage({ type: "error", text: errorText(error) });
    } finally {
      setBusy(false);
      onCreated().catch(() => {});
    }
  };

  return (
    <>
      <section className="vl-section">
        <div className="vl-section-head">
          <h2 className="vl-section-title">New experiment repository</h2>
        </div>
        <form className="vl-section-body repo-form" onSubmit={create}>
          <div className="repo-fields">
            <label className="flex flex-col gap-1 filter-label repo-wide">
              Experiment name
              <input
                className="filter-input"
                placeholder="e.g. Bubble Sort"
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
                autoComplete="off"
                required
              />
            </label>
            <label className="flex flex-col gap-1 filter-label">
              Institute
              <select className="filter-input" value={institute} onChange={(e) => setInstitute(e.target.value)} required>
                <option value="">Choose…</option>
                {options.institutes.map((i) => (
                  <option key={i.code} value={i.code}>
                    {i.code} — {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 filter-label">
              Short name in the repository name
              <input
                className="filter-input repo-mono"
                value={short}
                maxLength={60}
                onChange={(e) => {
                  setShortEdited(true);
                  setShortName(e.target.value.toLowerCase());
                }}
                spellCheck="false"
                autoComplete="off"
              />
              <span className="repo-hint">
                {shortEdited ? (
                  <button type="button" className="link-button repo-hint-button" onClick={() => setShortEdited(false)}>
                    Use the name worked out from the experiment name
                  </button>
                ) : (
                  "Worked out from the experiment name. You can shorten it."
                )}
              </span>
            </label>
            <label className="flex flex-col gap-1 filter-label">
              Lab (optional)
              <select className="filter-input" value={labId} onChange={(e) => setLabId(e.target.value)}>
                <option value="">Not linked to a lab yet</option>
                {labs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                    {institute ? "" : ` (${l.institute})`}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-1 filter-label">
              <label htmlFor="repo-developer">Developer's GitHub user name (optional)</label>
              <div className="flex flex-row gap-2">
                <input
                  id="repo-developer"
                  className="filter-input flex-1"
                  placeholder="e.g. octocat"
                  value={developer}
                  onChange={(e) => {
                    setDeveloper(e.target.value);
                    setPerson(null);
                    setPersonError("");
                  }}
                  onBlur={checkPerson}
                  spellCheck="false"
                  autoComplete="off"
                />
                <button type="button" className="users-secondary-button" onClick={checkPerson} disabled={!devLogin}>
                  Check
                </button>
              </div>
              {person && (
                <span className="repo-person">
                  {person.avatarUrl && <img src={person.avatarUrl} alt="" />}
                  <span>
                    <strong>{person.login}</strong>
                    {person.name ? ` — ${person.name}` : ""}. Will be invited with write access.
                  </span>
                </span>
              )}
              {personError && <span className="repo-bad">{personError}</span>}
            </div>
          </div>

          <div className="repo-preview" aria-live="polite">
            <div className="repo-preview-name">
              <span className="repo-preview-owner">{owner} /</span>{" "}
              <span className="repo-mono">
                {check?.repoName || (inst && short ? `exp-${short}-${inst.suffix}` : "exp-…")}
              </span>
            </div>
            <div className="repo-preview-state">
              {!title.trim() || !institute ? (
                <span className="repo-muted">Enter the experiment name and choose the institute.</span>
              ) : checking || !check ? (
                <span className="repo-muted">Checking the name…</span>
              ) : !check.valid || !check.available ? (
                <span className="repo-bad">{check.problem}</span>
              ) : (
                <span className="repo-good">The name is free.</span>
              )}
            </div>
            <dl className="repo-facts">
              <dt>Template</dt>
              <dd className="repo-mono">{status?.experimentTemplate || "ph3-exp-template"}</dd>
              <dt>Branches</dt>
              <dd className="repo-mono">{(status?.branches || ["main", "dev", "testing"]).join(", ")}</dd>
              <dt>Visibility</dt>
              <dd>Public</dd>
              <dt>Description</dt>
              <dd>{check?.description || "—"}</dd>
            </dl>
            <button className="btn-p" type="submit" disabled={!canCreate}>
              {busy ? "Creating…" : "Create repository"}
            </button>
          </div>
        </form>
      </section>

      {message && (
        <div role="status" className={`vl-message ${message.type}`}>
          {message.text}{" "}
          {message.url && (
            <a className="table-link font-semibold" href={message.url} target="_blank" rel="noreferrer">
              Open on GitHub
            </a>
          )}
        </div>
      )}
    </>
  );
}

function History({ requests, loading }) {
  return (
    <section className="vl-section mx-6 mt-5 mb-10">
      <div className="vl-section-head">
        <h2 className="vl-section-title">
          Created from this app <span className="vl-section-note">({requests.length})</span>
        </h2>
      </div>
      <div className="vl-section-body flush vl-table-wrap">
        <table className="w-full text-left users-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Repository</th>
              <th>Experiment</th>
              <th>Lab</th>
              <th>Developer</th>
              <th>Requested by</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={7} className="text-gray-500">Loading…</td>
              </tr>
            )}
            {!loading && requests.length === 0 && (
              <tr>
                <td colSpan={7} className="text-gray-500">No repositories have been created from this app yet.</td>
              </tr>
            )}
            {requests.map((r) => (
              <tr key={r.id}>
                <td className="text-gray-600 whitespace-nowrap">{formatWhen(r.createdAt)}</td>
                <td className="repo-mono whitespace-nowrap">
                  {r.repoUrl ? (
                    <a className="table-link" href={r.repoUrl} target="_blank" rel="noreferrer">
                      {r.repoName}
                    </a>
                  ) : (
                    r.repoName
                  )}
                </td>
                <td>
                  {r.title}
                  <span className="text-gray-500"> · {r.institute}</span>
                </td>
                <td className="text-gray-600">{r.labName || ""}</td>
                <td className="text-gray-600">{r.developer || ""}</td>
                <td className="text-gray-600">{r.requestedBy}</td>
                <td>
                  <span className={`users-status repo-status ${r.status}`} title={r.error || undefined}>
                    {STATUS_LABEL[r.status] || r.status}
                  </span>
                  {r.error && <div className="repo-error-text">{r.error}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default CreateRepoPage;
