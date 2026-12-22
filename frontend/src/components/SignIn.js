import React from "react";
import NavImg from "../media/download.png";
import { LOGIN_API } from "../utils/config_data";
import "../css/index.css";
import "../css/App.css";
import "../css/theme.css";

// The sign-in page, and the short screens around signing in (going to
// GitHub, finishing sign-in, sign-in failed), in the Slate & Saffron look.

const AuthShell = ({ children }) => (
  <div className="vl-app auth-page">
    <header className="vl-topbar">
      <div className="vl-logo-box">
        <img src={NavImg} alt="Virtual Labs" />
      </div>
      <div className="vl-title-block">
        <div className="vl-title">Virtual Labs — Lab Deployment</div>
        <div className="vl-subtitle">Hosting and release tool for Virtual Labs</div>
      </div>
    </header>
    <main className="auth-main">{children}</main>
  </div>
);

const GithubIcon = () => (
  <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

const Feature = ({ title, text }) => (
  <li className="auth-feature">
    <span className="auth-feature-mark" aria-hidden="true" />
    <span>
      <strong>{title}</strong>
      <span className="auth-feature-text">{text}</span>
    </span>
  </li>
);

const hasToken = () => {
  try {
    const token = localStorage.getItem("accessToken");
    return Boolean(token) && token !== "undefined";
  } catch (e) {
    return false;
  }
};

const SignIn = () => {
  const [leaving, setLeaving] = React.useState(false);
  const signedIn = hasToken();

  const signIn = () => {
    setLeaving(true);
    window.location.href = signedIn ? "/dashboard" : LOGIN_API;
  };

  return (
    <AuthShell>
      <div className="auth-card">
        <section className="auth-intro">
          <div className="auth-eyebrow">Virtual Labs</div>
          <h1 className="auth-intro-title">Lab Deployment</h1>
          <p className="auth-intro-text">
            Host Virtual Labs, keep each lab's descriptor up to date, and see what is live.
          </p>
          <ul className="auth-features">
            <Feature title="Dashboard" text="Labs and experiments by phase, institute and domain" />
            <Feature title="Deploy" text="Host many labs at once, or go back to an earlier version" />
            <Feature title="Hosting history" text="Every hosting, with its request and who did it" />
          </ul>
        </section>

        <section className="auth-form">
          <h2 className="auth-form-title">{signedIn ? "Welcome back" : "Sign in"}</h2>
          <p className="auth-form-text">
            {signedIn
              ? "You are already signed in on this browser."
              : "Use your GitHub account to sign in."}
          </p>
          <button className="btn-p auth-button" onClick={signIn} disabled={leaving}>
            {signedIn ? (
              leaving ? "Opening..." : "Continue to the app"
            ) : (
              <>
                <GithubIcon />
                {leaving ? "Opening GitHub..." : "Sign in with GitHub"}
              </>
            )}
          </button>
          <p className="auth-note">
            Only people an admin has added can sign in. If you see "No access yet" after signing in,
            ask your Lab Deployment admin to add your GitHub user name.
          </p>
        </section>
      </div>
    </AuthShell>
  );
};

// One short message with a spinner, for the moments in between.
const AuthMessage = ({ title, text, action }) => (
  <AuthShell>
    <div className="auth-card auth-card-small" role="status" aria-live="polite">
      <section className="auth-form">
        {!action && <span className="auth-spinner" aria-hidden="true" />}
        <h2 className="auth-form-title">{title}</h2>
        {text && <p className="auth-form-text">{text}</p>}
        {action}
      </section>
    </div>
  </AuthShell>
);

export { SignIn, AuthMessage };
export default SignIn;
