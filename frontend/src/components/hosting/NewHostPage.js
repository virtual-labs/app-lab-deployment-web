import React from "react";
import axios from "axios";
import { SEARCH_API } from "../../utils/config_data";
import { prepareDeployItem } from "../../utils/prepareDeploy";
import { useDeployLabList } from "../../utils/useLabList";
import HostingInfoForm from "../HostingInfoForm";

// Hosting > Host a new lab: a lab that is not in the tool yet. Its details
// are read from the repository's lab-descriptor.json, saved as a lab, and the
// lab can then go straight into the deploy queue.

const errorText = (error) =>
  error?.response?.data?.msg || error?.message || "Something went wrong. Try again.";

const repoNameFrom = (link) => {
  const clean = link.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  return clean.split("/").pop() || "";
};

const DETAILS = [
  ["labName", "Lab name"],
  ["university", "Institute"],
  ["discipline", "Discipline"],
  ["labLink", "Lab address"],
  ["labURL", "Repository"],
  ["descriptorURL", "Descriptor"],
];

// title and intro replace the page's heading (Host New Lab's second step).
function NewHostPage({ onOpenQueue, title, intro }) {
  const [link, setLink] = React.useState("");
  const [lab, setLab] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [preparing, setPreparing] = React.useState(false);
  const [message, setMessage] = React.useState(null);
  const [saved, setSaved] = React.useState(null);
  const [deployItem, setDeployItem] = React.useState(null);
  const { deployLabList } = useDeployLabList();

  const repoName = lab ? repoNameFrom(lab.labURL) : "";
  const inQueue = Boolean(saved) && deployLabList.some((l) => l.repoName === saved.repoName);

  const load = async (e) => {
    e.preventDefault();
    const name = repoNameFrom(link);
    if (!name || loading) return;
    setLoading(true);
    setMessage(null);
    setLab(null);
    setSaved(null);
    try {
      const response = await axios.get(
        `${SEARCH_API}/get_descriptor?reponame=${encodeURIComponent(name)}&want_descriptor_url=1`
      );
      const d = response.data;
      setLab({
        university: d.collegeName,
        labName: d.lab,
        labLink: d.baseUrl,
        discipline: d.broadArea?.name,
        labURL: link.trim(),
        descriptorURL: d.descriptorURL,
      });
    } catch (error) {
      setMessage({ kind: "error", text: `Couldn't read the lab's descriptor: ${errorText(error)}` });
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (!lab || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await axios.post(`${SEARCH_API}/add_lab`, lab);
      // Read it back as Lab Search shows it, to put it in the deploy queue.
      const found = await axios.get(`${SEARCH_API}?search=${encodeURIComponent(repoName)}`);
      const match = (found.data.labs || []).find((l) => (l.repoName || "").toLowerCase() === repoName.toLowerCase());
      if (match) {
        setSaved(match);
        setMessage({ kind: "ok", text: response.data.message || "Lab added." });
      } else {
        setMessage({ kind: "warn", text: "The lab was added, but it couldn't be read back. Find it in Rehost Lab to deploy it." });
      }
    } catch (error) {
      setMessage({ kind: "error", text: `Couldn't add the lab: ${errorText(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const addToQueue = async () => {
    if (!saved || preparing) return;
    setPreparing(true);
    setMessage(null);
    try {
      setDeployItem(await prepareDeployItem(saved));
    } catch (error) {
      setMessage({ kind: "error", text: error.message });
    } finally {
      setPreparing(false);
    }
  };

  const startOver = () => {
    setLink("");
    setLab(null);
    setSaved(null);
    setMessage(null);
  };

  return (
    <div className="relative flex flex-1 flex-col overflow-auto">
      {deployItem && (
        <HostingInfoForm
          temLab={deployItem}
          setModal={(open) => {
            if (!open) setDeployItem(null);
          }}
        />
      )}
      <div className="flex flex-col gap-5 px-6 pt-5 pb-10">
        <div>
          <h1 className="page-h">{title || "Host a new lab"}</h1>
          <p className="page-sub">
            For a lab that has never been hosted. Its details come from the lab-descriptor.json in its repository.
          </p>
        </div>
        {intro}

        <section className="vl-section">
          <div className="vl-section-head">
            <h2 className="vl-section-title">1. Lab repository</h2>
          </div>
          <form className="vl-section-body flex flex-col gap-3" onSubmit={load}>
            <label className="flex flex-col gap-1 filter-label">
              GitHub repository link
              <div className="flex flex-row gap-2">
                <input
                  className="filter-input flex-1"
                  placeholder="https://github.com/virtual-labs/lab-..."
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  disabled={loading || saving}
                  spellCheck="false"
                  autoComplete="off"
                />
                <button type="submit" className="btn-p" disabled={loading || saving || !repoNameFrom(link)}>
                  {loading ? "Reading…" : "Load"}
                </button>
              </div>
            </label>
          </form>
        </section>

        {message && (
          <div role="status" className={`vl-message ${message.kind}`}>
            {message.text}
          </div>
        )}

        {lab && (
          <section className="vl-section">
            <div className="vl-section-head">
              <h2 className="vl-section-title">2. Check the details</h2>
            </div>
            <div className="vl-section-body flush vl-table-wrap">
              <table className="w-full text-left users-table host-details">
                <tbody>
                  {DETAILS.map(([key, label]) => (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      <td>
                        {/^https?:\/\//.test(lab[key] || "") ? (
                          <a className="table-link" href={lab[key]} target="_blank" rel="noreferrer">
                            {lab[key]}
                          </a>
                        ) : (
                          lab[key] || <span className="repo-muted">Not in the descriptor</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="vl-section-body flex flex-row flex-wrap items-center gap-3">
              {!saved ? (
                <button type="button" className="btn-p" onClick={save} disabled={saving}>
                  {saving ? "Adding…" : "Add lab"}
                </button>
              ) : inQueue ? (
                <>
                  <span className="repo-good">In the deploy queue</span>
                  <button type="button" className="btn-p" onClick={onOpenQueue}>
                    Open the deploy queue
                  </button>
                </>
              ) : (
                <button type="button" className="btn-p" onClick={addToQueue} disabled={preparing}>
                  {preparing ? "Reading tags and workflows…" : "3. Add to deploy queue"}
                </button>
              )}
              {saved && (
                <button type="button" className="users-secondary-button" onClick={startOver}>
                  Host another lab
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default NewHostPage;
