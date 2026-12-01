import { useState } from "react";
import { sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "./compareFirebase";
import { Spinner } from "../authUi";
import { CompareScreen } from "./CompareScreen";
import { SUPER_ADMIN_EMAIL } from "../platform.js";

const MIN_PASSWORD = 8;
const isAdminEmail = (email) => email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;

function messageFor(err, mode) {
  switch (err?.code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "That email and password don't match. Check them and try again.";
    case "auth/email-already-in-use":
      return mode === "setup"
        ? "The admin password has already been created. Sign in instead, or use Forgot password."
        : "An account with this email already exists. Sign in instead, then request access.";
    case "auth/invalid-email":
      return "That doesn't look like a valid email address.";
    case "auth/weak-password":
      return `Choose a password with at least ${MIN_PASSWORD} characters.`;
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "Can't reach the server. Check your internet connection.";
    default:
      return err?.message || "Something went wrong. Please try again.";
  }
}

/**
 * Sign in, create an account (which sends an access request), reset a password,
 * or — for the built-in EndDay Reports admin — create the admin password the first time.
 */
export default function CompareAuth({ onCreateAccount, onCreateAdmin }) {
  const [mode, setMode] = useState("signin"); // signin | signup | reset | setup
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const switchMode = (next) => {
    setMode(next);
    setError("");
    setNotice("");
    setPassword("");
    setConfirm("");
    if (next === "setup") setEmail(SUPER_ADMIN_EMAIL);
  };

  const handleSubmit = async (evt) => {
    evt.preventDefault();
    setError("");
    setNotice("");
    if ((mode === "signup" || mode === "setup") && password.length < MIN_PASSWORD) {
      setError(`Choose a password with at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (mode === "setup" && password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      if (mode === "signin") {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (mode === "setup") {
        await onCreateAdmin(password);
      } else if (mode === "signup") {
        if (isAdminEmail(email)) {
          await onCreateAdmin(password);
        } else {
          await onCreateAccount(name.trim(), email.trim(), password);
        }
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        setNotice(`If ${email.trim()} has an account, a reset link is on its way. Check your inbox and spam folder.`);
      }
    } catch (err) {
      console.error(err);
      setError(messageFor(err, mode));
    }
    setLoading(false);
  };

  const submitLabel = {
    signin: "Sign in",
    signup: "Create account & request access",
    reset: "Send reset link",
    setup: "Create admin password",
  }[mode];

  const disabled = loading || !email.trim()
    || (mode !== "reset" && !password)
    || (mode === "signup" && !name.trim() && !isAdminEmail(email))
    || (mode === "setup" && !confirm);

  return (
    <CompareScreen subtitle="Restaurant comparison dashboard">
      {mode === "reset" && (
        <>
          <h1 className="au-h">Reset your password</h1>
          <p className="au-p">Enter your account email and we&apos;ll send you a link to choose a new password.</p>
        </>
      )}
      {mode === "setup" && (
        <>
          <h1 className="au-h">Create your admin password</h1>
          <p className="au-p">
            This sets the password for the EndDay Reports admin account. Next, we&apos;ll email a one-time link to {SUPER_ADMIN_EMAIL} to confirm it&apos;s you.
          </p>
        </>
      )}
      {(mode === "signin" || mode === "signup") && (
        <div className="au-tabs" role="tablist" aria-label="Sign in or create an account">
          <button type="button" role="tab" className="au-tab" aria-selected={mode === "signin"} onClick={() => switchMode("signin")}>Sign in</button>
          <button type="button" role="tab" className="au-tab" aria-selected={mode === "signup"} onClick={() => switchMode("signup")}>Create account</button>
        </div>
      )}

      <form className="au-stack" style={mode === "signin" || mode === "signup" ? { marginTop: 0 } : undefined} onSubmit={handleSubmit} noValidate>
        {mode === "signup" && !isAdminEmail(email) && (
          <div className="au-field">
            <label className="au-label" htmlFor="cp-name">Your name</label>
            <input id="cp-name" className="au-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
          </div>
        )}
        <div className="au-field">
          <label className="au-label" htmlFor="cp-email">Email</label>
          <input
            id="cp-email" className="au-input" type="email" inputMode="email"
            autoComplete={mode === "signup" ? "email" : "username"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={email} onChange={(e) => setEmail(e.target.value)} readOnly={mode === "setup"} required
          />
        </div>
        {mode !== "reset" && (
          <div className="au-field">
            <label className="au-label" htmlFor="cp-password">
              {mode === "setup" ? "New password" : "Password"}
              {mode === "signin" && (
                <button type="button" className="au-link" style={{ fontSize: 13, padding: 0 }} onClick={() => switchMode("reset")}>Forgot password?</button>
              )}
            </label>
            <input
              id="cp-password" className="au-input" type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password} onChange={(e) => setPassword(e.target.value)} required
            />
            {(mode === "signup" || mode === "setup") && <div className="au-hint">At least {MIN_PASSWORD} characters.</div>}
          </div>
        )}
        {mode === "setup" && (
          <div className="au-field">
            <label className="au-label" htmlFor="cp-confirm">Confirm password</label>
            <input id="cp-confirm" className="au-input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
        )}

        {mode === "signin" && isAdminEmail(email) && (
          <div className="au-alert info">
            First time signing in as the EndDay Reports admin?{" "}
            <button type="button" className="au-link" style={{ padding: 0 }} onClick={() => switchMode("setup")}>Create your admin password</button>
          </div>
        )}
        {mode === "signin" && !isAdminEmail(email) && (
          <div className="au-alert info">Already have a restaurant admin login? Sign in with the same email and password to request access.</div>
        )}
        {mode === "signup" && !isAdminEmail(email) && (
          <div className="au-alert info">The EndDay Reports admin approves every account and chooses which restaurants you can see.</div>
        )}
        {error && <div className="au-alert error" role="alert">{error}</div>}
        {notice && <div className="au-alert success" role="status">{notice}</div>}

        <button className="au-btn primary" type="submit" disabled={disabled}>
          {loading && <Spinner />}
          {mode === "signup" && isAdminEmail(email) ? "Create admin password" : submitLabel}
        </button>
      </form>

      {(mode === "reset" || mode === "setup") && (
        <div className="au-foot" style={{ marginTop: 18 }}>
          <button type="button" className="au-link" onClick={() => switchMode("signin")}>Back to sign in</button>
        </div>
      )}
    </CompareScreen>
  );
}
