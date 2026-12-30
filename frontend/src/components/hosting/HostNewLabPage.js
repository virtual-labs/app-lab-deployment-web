import React from "react";
import CreateRepoPage from "../repos/CreateRepoPage";
import NewHostPage from "./NewHostPage";

// Host New Lab, in two steps:
// 1. Lab repository: create the lab's repository (Admins). If it already
//    exists, Next goes straight on.
// 2. Host the lab: read its descriptor, add it, and add it to the deploy queue.
// Deployers can't create repositories, so they start on step 2.

const Steps = ({ step, canCreate, onStep }) => (
  <ol className="host-steps" aria-label="Steps">
    {[
      [1, "Lab repository"],
      [2, "Host the lab"],
    ].map(([n, label]) => {
      const disabled = n === 1 && !canCreate;
      return (
        <li key={n}>
          <button
            type="button"
            className={`host-step ${step === n ? "on" : ""}`}
            aria-current={step === n ? "step" : undefined}
            disabled={disabled}
            title={disabled ? "Creating a lab repository needs an Admin" : undefined}
            onClick={() => onStep(n)}
          >
            <span className="host-step-n">{n}</span>
            {label}
          </button>
        </li>
      );
    })}
  </ol>
);

function HostNewLabPage({ isAdmin, onOpenQueue, onOpenHistory }) {
  const [step, setStep] = React.useState(isAdmin ? 1 : 2);
  const steps = <Steps step={step} canCreate={isAdmin} onStep={setStep} />;

  if (step === 1) {
    return (
      <CreateRepoPage
        mode="lab"
        title="Host New Lab"
        onOpenHistory={onOpenHistory}
        intro={steps}
        footer={
          <section className="vl-section host-next">
            <div className="vl-section-body flex flex-row flex-wrap items-center justify-between gap-3">
              <p className="host-next-text">
                If the lab repository is already created, you can go on to the next step: select <strong>Next</strong>.
              </p>
              <button type="button" className="btn-p" onClick={() => setStep(2)}>
                Next: host the lab →
              </button>
            </div>
          </section>
        }
      />
    );
  }

  return (
    <NewHostPage
      title="Host New Lab"
      onOpenQueue={onOpenQueue}
      intro={
        <>
          {steps}
          {!isAdmin && (
            <p className="repo-hint">If the lab's repository hasn't been created yet, ask an Admin to create it first.</p>
          )}
        </>
      }
    />
  );
}

export default HostNewLabPage;
