import React from "react";
import axios from "axios";
import { REPOS_API } from "../../utils/config_data";

// Create Repo page, Lab repository: read a forum hosting request, check every
// experiment's repository and tag, preview lab-descriptor.json, then create
// the lab repository. The server repeats every check before creating.

const errorText = (error) =>
  (error.response && error.response.data && error.response.data.msg) || error.message || "Something went wrong. Try again.";

const EMPTY = {
  labName: "",
  institute: "",
  phase: "",
  broadArea: "",
  shortName: "",
  baseUrl: "",
  introduction: "",
  objective: "",
  universities: "",
  ug: "",
  pg: "",
  experiments: [],
};

const lines = (text) =>
  String(text || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

function LabRepoForm({ status, onCreated }) {
  const [options, setOptions] = React.useState({ phases: [], broadAreas: [], institutes: [], template: "ph3-lab-template" });
  const [issueUrl, setIssueUrl] = React.useState("");
  const [form, setForm] = React.useState(EMPTY);
  const [notes, setNotes] = React.useState([]);
  const [reading, setReading] = React.useState(false);
  const [readError, setReadError] = React.useState("");
  const [checking, setChecking] = React.useState(false);
  const [check, setCheck] = React.useState(null);
  const [checkedKey, setCheckedKey] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [message, setMessage] = React.useState(null);

  React.useEffect(() => {
    axios
      .get(`${REPOS_API}/labs/options`)
      .then((r) => setOptions(r.data))
      .catch(() => {});
  }, []);

  const owner = status?.owner || "virtual-labs";
  const set = (changes) => setForm((f) => ({ ...f, ...changes }));

  // What is sent to the server, and the key that says whether it was checked.
  const payload = React.useMemo(
    () => ({
      issueUrl: issueUrl.trim(),
      labName: form.labName,
      institute: form.institute,
      phase: form.phase,
      broadArea: form.broadArea,
      shortName: form.shortName.trim(),
      baseUrl: form.baseUrl.trim(),
      introduction: form.introduction,
      objective: form.objective,
      universities: lines(form.universities),
      targetAudience: { UG: lines(form.ug), PG: lines(form.pg) },
      experiments: form.experiments.map((e) => ({ name: e.name, repo: e.repo.trim(), tag: e.tag.trim() })),
    }),
    [issueUrl, form]
  );
  const key = JSON.stringify(payload);
  const checkedNow = check && checkedKey === key;

  const readIssue = async () => {
    setReading(true);
    setReadError("");
    setMessage(null);
    setCheck(null);
    try {
      const response = await axios.post(`${REPOS_API}/labs/read-issue`, { issueUrl });
      const f = response.data.fields;
      setForm({
        labName: f.labName || "",
        institute: f.institute || "",
        phase: f.phase || "",
        broadArea: f.broadArea || "",
        shortName: f.shortName || "",
        baseUrl: f.baseUrl || "",
        introduction: f.introduction || "",
        objective: f.objective || "",
        universities: (f.universities || []).join("\n"),
        ug: (f.targetAudience?.UG || []).join("\n"),
        pg: (f.targetAudience?.PG || []).join("\n"),
        experiments: (f.experiments || []).map((e, i) => ({ key: `${Date.now()}-${i}`, ...e })),
      });
      setNotes([
        ...(f.notes || []),
        ...(f.discipline && !f.broadArea ? [`Choose the broad area for the discipline "${f.discipline}"`] : []),
        ...(f.phaseText && !f.phase ? [`Choose the phase for "${f.phaseText}"`] : []),
      ]);
    } catch (error) {
      setReadError(errorText(error));
    } finally {
      setReading(false);
    }
  };

  const runCheck = async () => {
    setChecking(true);
    setMessage(null);
    try {
      const response = await axios.post(`${REPOS_API}/labs/check`, payload);
      setCheck(response.data);
      setCheckedKey(key);
    } catch (error) {
      setCheck({ ok: false, problems: [errorText(error)] });
      setCheckedKey(key);
    } finally {
      setChecking(false);
    }
  };

  const create = async () => {
    if (!checkedNow || !check.ok) return;
    const confirmLines = [
      `Create ${owner}/${check.repoName}?`,
      "",
      `From the template: ${options.template}, public, main branch only`,
      `Base address: ${check.baseUrl}`,
      `Experiments: ${form.experiments.length}, all repositories and tags checked`,
      "lab-descriptor.json is written in one commit. No developer access is given.",
      "",
      "A repository cannot be deleted from this app.",
    ];
    if (!window.confirm(confirmLines.join("\n"))) return;
    setCreating(true);
    setMessage(null);
    try {
      const response = await axios.post(`${REPOS_API}/labs`, payload);
      const r = response.data.request;
      setMessage({
        type: r.status === "created" ? "ok" : "warn",
        text: r.status === "created" ? `${r.repoName} was created with its lab-descriptor.json.` : `${r.repoName} was created, but: ${r.error}`,
        url: r.repoUrl,
      });
      setCheck(null);
    } catch (error) {
      setMessage({ type: "error", text: errorText(error) });
    } finally {
      setCreating(false);
      onCreated().catch(() => {});
    }
  };

  const startNew = () => {
    setIssueUrl("");
    setForm(EMPTY);
    setNotes([]);
    setReadError("");
    setCheck(null);
    setMessage(null);
  };

  const editRow = (rowKey, changes) =>
    set({ experiments: form.experiments.map((e) => (e.key === rowKey ? { ...e, ...changes } : e)) });
  const removeRow = (rowKey) => set({ experiments: form.experiments.filter((e) => e.key !== rowKey) });
  const addRow = () => set({ experiments: [...form.experiments, { key: `${Date.now()}`, name: "", repo: "", tag: "" }] });

  const rowCheck = (i) => checkedNow && check.experiments && check.experiments.find((r) => r.index === i);
  const busy = reading || checking || creating;
  const filled = form.labName || form.experiments.length;

  return (
    <>
      <section className="vl-section">
        <div className="vl-section-head">
          <h2 className="vl-section-title">New lab repository</h2>
          <span className="vl-section-note">From {options.template}, main branch only</span>
        </div>
        <div className="vl-section-body flex flex-col gap-3">
          <label className="flex flex-col gap-1 filter-label">
            Forum issue link (lab hosting request)
            <div className="flex flex-row gap-2">
              <input
                className="filter-input flex-1"
                placeholder="https://github.com/virtual-labs/engineers-forum/issues/1221"
                value={issueUrl}
                onChange={(e) => setIssueUrl(e.target.value)}
                disabled={busy}
                spellCheck="false"
                autoComplete="off"
              />
              <button type="button" className="btn-p" onClick={readIssue} disabled={busy || !issueUrl.trim()}>
                {reading ? "Reading…" : "Read the issue"}
              </button>
              {filled ? (
                <button type="button" className="users-secondary-button" onClick={startNew} disabled={busy}>
                  Start a new lab
                </button>
              ) : null}
            </div>
            <span className="repo-hint">The form is filled in from the issue. Check every field before creating.</span>
          </label>
          {readError && (
            <div role="status" className="vl-message error">
              {readError}
            </div>
          )}
          {notes.length > 0 && (
            <div role="status" className="vl-message warn">
              {notes.map((n) => (
                <div key={n}>{n}</div>
              ))}
            </div>
          )}
        </div>
      </section>

      {filled ? (
        <>
          <section className="vl-section">
            <div className="vl-section-head">
              <h2 className="vl-section-title">Lab details</h2>
            </div>
            <div className="vl-section-body repo-fields lab-fields">
              <label className="flex flex-col gap-1 filter-label repo-wide">
                Lab Name
                <input className="filter-input" value={form.labName} maxLength={150} onChange={(e) => set({ labName: e.target.value })} disabled={busy} />
              </label>
              <label className="flex flex-col gap-1 filter-label">
                Institute
                <select className="filter-input" value={form.institute} onChange={(e) => set({ institute: e.target.value })} disabled={busy}>
                  <option value="">Choose…</option>
                  {options.institutes.map((i) => (
                    <option key={i.code} value={i.code}>
                      {i.code} — {i.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 filter-label">
                Phase
                <select className="filter-input" value={form.phase} onChange={(e) => set({ phase: e.target.value })} disabled={busy}>
                  <option value="">Choose…</option>
                  {options.phases.map((p) => (
                    <option key={p} value={p}>
                      {p === "3-ext" ? "Extended Phase 3 (3-ext)" : `Phase ${p}`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 filter-label">
                Broad Area
                <select className="filter-input" value={form.broadArea} onChange={(e) => set({ broadArea: e.target.value })} disabled={busy}>
                  <option value="">Choose…</option>
                  {options.broadAreas.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 filter-label">
                Repository short name
                <input
                  className="filter-input repo-mono"
                  value={form.shortName}
                  onChange={(e) => set({ shortName: e.target.value.toLowerCase() })}
                  disabled={busy}
                  spellCheck="false"
                />
                <span className="repo-hint repo-mono">
                  {owner}/lab-{form.shortName || "…"}-
                  {options.institutes.find((i) => i.code === form.institute)?.suffix || "…"}
                </span>
              </label>
              <label className="flex flex-col gap-1 filter-label">
                Base address
                <input
                  className="filter-input repo-mono"
                  value={form.baseUrl}
                  onChange={(e) => set({ baseUrl: e.target.value.toLowerCase() })}
                  disabled={busy}
                  spellCheck="false"
                />
                <span className="repo-hint">Initials of the lab name and the institute, e.g. tiv-iitg.vlabs.ac.in</span>
              </label>
              <label className="flex flex-col gap-1 filter-label repo-wide">
                Introduction
                <textarea className="filter-input repo-list" rows={5} value={form.introduction} onChange={(e) => set({ introduction: e.target.value })} disabled={busy} />
              </label>
              <label className="flex flex-col gap-1 filter-label repo-wide">
                Objective
                <textarea className="filter-input repo-list" rows={5} value={form.objective} onChange={(e) => set({ objective: e.target.value })} disabled={busy} />
                <span className="repo-hint">Bullet points from the issue are already turned into an HTML list.</span>
              </label>
              <label className="flex flex-col gap-1 filter-label repo-wide">
                Course alignment: universities, one per line
                <textarea className="filter-input repo-list" rows={5} value={form.universities} onChange={(e) => set({ universities: e.target.value })} disabled={busy} />
              </label>
              <label className="flex flex-col gap-1 filter-label">
                Target audience: UG, one per line
                <textarea className="filter-input repo-list" rows={3} value={form.ug} onChange={(e) => set({ ug: e.target.value })} disabled={busy} />
              </label>
              <label className="flex flex-col gap-1 filter-label">
                Target audience: PG, one per line
                <textarea className="filter-input repo-list" rows={3} value={form.pg} onChange={(e) => set({ pg: e.target.value })} disabled={busy} />
              </label>
            </div>
          </section>

          <section className="vl-section">
            <div className="vl-section-head">
              <h2 className="vl-section-title">
                Experiments <span className="vl-section-note">({form.experiments.length})</span>
              </h2>
              <button type="button" className="users-secondary-button" onClick={addRow} disabled={busy}>
                Add an experiment
              </button>
            </div>
            <div className="vl-section-body flush vl-table-wrap">
              <table className="w-full users-table repo-rows">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Experiment name</th>
                    <th>Repository</th>
                    <th>Tag</th>
                    <th>Check</th>
                    <th aria-label="Remove" />
                  </tr>
                </thead>
                <tbody>
                  {form.experiments.map((e, i) => {
                    const r = rowCheck(i);
                    return (
                      <tr key={e.key}>
                        <td className="text-gray-500">{i + 1}</td>
                        <td>
                          <input className="filter-input lab-cell-wide" value={e.name} onChange={(ev) => editRow(e.key, { name: ev.target.value })} disabled={busy} aria-label={`Name of experiment ${i + 1}`} />
                        </td>
                        <td>
                          <input className="filter-input repo-mono lab-cell-wide" value={e.repo} onChange={(ev) => editRow(e.key, { repo: ev.target.value })} disabled={busy} spellCheck="false" aria-label={`Repository of experiment ${i + 1}`} />
                        </td>
                        <td>
                          <input className="filter-input repo-mono lab-cell-tag" value={e.tag} placeholder="v1.0.0" onChange={(ev) => editRow(e.key, { tag: ev.target.value })} disabled={busy} spellCheck="false" aria-label={`Tag of experiment ${i + 1}`} />
                        </td>
                        <td>
                          {!r ? (
                            <span className="repo-muted">{checking ? "Checking…" : "Not checked"}</span>
                          ) : r.problem ? (
                            <span className="repo-bad">{r.problem}</span>
                          ) : (
                            <span className="repo-good">Repository and tag found</span>
                          )}
                        </td>
                        <td>
                          <button type="button" className="link-button" onClick={() => removeRow(e.key)} disabled={busy}>
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="vl-section">
            <div className="vl-section-head">
              <h2 className="vl-section-title">Check and create</h2>
              <div className="flex flex-row gap-2 ml-auto">
                <button type="button" className="users-secondary-button" onClick={runCheck} disabled={busy}>
                  {checking ? "Checking…" : checkedNow ? "Check again" : "Check"}
                </button>
                <button type="button" className="btn-p" onClick={create} disabled={busy || !status?.configured || !checkedNow || !check.ok}>
                  {creating ? "Creating…" : "Create lab repository"}
                </button>
              </div>
            </div>
            <div className="vl-section-body flex flex-col gap-3">
              {!check && <span className="repo-muted">Check the form first: every experiment's repository and tag must exist.</span>}
              {check && !checkedNow && <span className="repo-muted">The form has changed since the last check. Check again before creating.</span>}
              {checkedNow && check.problems && check.problems.length > 0 && (
                <div role="status" className="vl-message error">
                  <strong>Nothing can be created until these are fixed:</strong>
                  <ul className="lab-problems">
                    {check.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
              {checkedNow && check.ok && (
                <div role="status" className="vl-message ok">
                  All {form.experiments.length} experiment repositories and tags were found. {check.repoName} and {check.baseUrl} are free.
                </div>
              )}
              {checkedNow && check.content && (
                <>
                  <dl className="repo-facts">
                    <dt>Repository</dt>
                    <dd className="repo-mono">
                      {owner}/{check.repoName}
                    </dd>
                    <dt>Description</dt>
                    <dd>{check.description}</dd>
                  </dl>
                  <details open>
                    <summary className="filter-label">lab-descriptor.json</summary>
                    <pre className="lab-preview">{check.content}</pre>
                  </details>
                </>
              )}
            </div>
          </section>
        </>
      ) : null}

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

export default LabRepoForm;
