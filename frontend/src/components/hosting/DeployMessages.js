import React from "react";
import { copyAndOpen } from "../../utils/copyText";

// View Deploy Queue: once a lab's deployment is done, a message to post on its
// hosting request issue, tagging the requester. The app never posts it: the
// button copies it and opens the issue, and the person posts it.
//
// - A lab never hosted before: hosted successfully, with its URL, to approve.
// - A lab hosted before: rehosted successfully.
// - A revert: reverted to the previous version.

export const deployMessage = (lab) => {
  const who = lab.requesterHandle ? `@${lab.requesterHandle}` : "@<GitHub handle>";
  if (lab.revert) return `${who} The lab is reverted to the previous version.`;
  if (lab.hostedBefore) return `${who} The lab is rehosted successfully.`;
  return `${who} The lab is hosted successfully.\nURL: ${lab.labLink || "<lab URL>"}\nPlease check and approve.`;
};

const kindOf = (lab) => (lab.revert ? "Reverted" : lab.hostedBefore ? "Rehosted" : "New lab hosted");

const isIssueLink = (url) => /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+/.test((url || "").trim());

function MessageCard({ lab }) {
  const [text, setText] = React.useState(() => deployMessage(lab));
  const [note, setNote] = React.useState(null);
  const link = (lab.hostingURL || "").trim();

  const go = async () => {
    setNote(await copyAndOpen(text, link));
  };

  return (
    <div className="deploy-msg">
      <div className="deploy-msg-head">
        <span className="deploy-msg-lab">{lab.labName || lab.repoName}</span>
        <span className="deploy-msg-kind">{kindOf(lab)}</span>
      </div>
      <textarea
        className="deploy-msg-text"
        value={text}
        rows={text.split("\n").length}
        onChange={(e) => setText(e.target.value)}
        aria-label={`Message for ${lab.labName || lab.repoName}`}
      />
      {!lab.requesterHandle && (
        <p className="repo-error-text">No GitHub handle was given for this lab: replace &lt;GitHub handle&gt; before posting.</p>
      )}
      <div className="deploy-msg-actions">
        {isIssueLink(link) ? (
          <button type="button" className="btn-p" onClick={go}>
            Copy and open the issue
          </button>
        ) : (
          <span className="repo-hint">The hosting request link is not a GitHub issue, so copy the message by hand.</span>
        )}
        {link && (
          <a className="table-link" href={link} target="_blank" rel="noreferrer">
            {isIssueLink(link) ? `Issue #${link.split("/issues/")[1].split(/[#/?]/)[0]}` : link}
          </a>
        )}
      </div>
      {note && <p className={note.ok ? "repo-good repo-small" : "repo-error-text"}>{note.text}</p>}
    </div>
  );
}

function DeployMessages({ labs }) {
  const done = labs.filter((l) => l.status === "done");
  if (done.length === 0) return null;
  return (
    <section className="vl-section mx-6 mb-5">
      <div className="vl-section-head">
        <h2 className="vl-section-title">
          Messages for the hosting requests <span className="vl-section-note">({done.length})</span>
        </h2>
      </div>
      <div className="vl-section-body flex flex-col gap-4">
        <p className="page-sub m-0">
          For each lab deployed, check the message, then copy it and post it on the issue.
        </p>
        {done.map((lab) => (
          <MessageCard key={lab.repoName} lab={lab} />
        ))}
      </div>
    </section>
  );
}

export default DeployMessages;
