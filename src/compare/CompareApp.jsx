import { useCallback, useEffect, useRef, useState } from "react";
import {
  createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, signOut, updateProfile,
} from "firebase/auth";
import { auth } from "./compareFirebase";
import { api } from "./api";
import { LoadingScreen, Spinner } from "../authUi";
import { CompareScreen } from "./CompareScreen";
import CompareAuth from "./CompareAuth";
import CompareDashboard from "./CompareDashboard";
import CompareAccess from "./CompareAccess";
import { useAutoRefresh } from "../useAutoRefresh";
import { SUPER_ADMIN_EMAIL } from "../platform.js";
import "./compare.css";

export default function CompareApp() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [me, setMe] = useState(null); // response of /compare-api/me
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("dashboard");
  const signupName = useRef("");

  useAutoRefresh(() => true, 300000);

  useEffect(() => onAuthStateChanged(auth, (u) => {
    setUser(u);
    setMe(null);
    setLoadError("");
    setChecking(false);
  }), []);

  // Sends the access request a brand-new account asked for, then reads /me.
  const fetchMe = useCallback(async (forceRefresh = false) => {
    if (signupName.current) {
      const name = signupName.current;
      signupName.current = "";
      await api("request", { method: "POST", body: { name } });
    }
    return api("me", { forceRefresh });
  }, []);

  const showMe = (next) => { setLoadError(""); setMe(next); };
  const showError = (err) => { console.error(err); setLoadError(err.message); };

  const loadMe = ({ forceRefresh = false } = {}) => fetchMe(forceRefresh).then(showMe).catch(showError);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    fetchMe()
      .then((next) => { if (!cancelled) { setLoadError(""); setMe(next); } })
      .catch((err) => { if (!cancelled) { console.error(err); setLoadError(err.message); } });
    return () => { cancelled = true; };
  }, [user, fetchMe]);

  const createAccount = async (name, email, password) => {
    signupName.current = name;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      updateProfile(cred.user, { displayName: name }).catch(() => {});
      sendEmailVerification(cred.user).catch(() => {});
    } catch (err) {
      signupName.current = "";
      throw err;
    }
  };

  // The built-in admin needs no access request: once its email is verified the
  // server treats it as super admin.
  const createAdmin = async (password) => {
    const cred = await createUserWithEmailAndPassword(auth, SUPER_ADMIN_EMAIL, password);
    updateProfile(cred.user, { displayName: "EndDay Reports Admin" }).catch(() => {});
    sendEmailVerification(cred.user).catch(() => {});
  };

  const logout = () => signOut(auth);

  if (checking) return <LoadingScreen />;
  if (!user) return <CompareAuth onCreateAccount={createAccount} onCreateAdmin={createAdmin} />;

  if (loadError) {
    return (
      <CompareScreen subtitle="Restaurant comparison dashboard">
        <h1 className="au-h">Couldn&apos;t load your access</h1>
        <div className="au-alert error" role="alert">{loadError}</div>
        <div className="au-stack">
          <button className="au-btn primary" onClick={() => { setLoadError(""); loadMe(); }}>Try again</button>
          <button className="au-btn" onClick={logout}>Sign out</button>
        </div>
      </CompareScreen>
    );
  }
  if (!me) return <LoadingScreen />;

  if (me.needsVerification) {
    return <VerifyEmail email={me.email} onDone={() => loadMe({ forceRefresh: true })} onSignOut={logout} />;
  }
  if (me.status === "none") return <RequestAccess me={me} onSent={() => loadMe()} onSignOut={logout} />;
  if (me.status === "pending") return <Waiting me={me} onCheck={() => loadMe()} onSignOut={logout} />;
  if (me.status === "rejected") {
    return (
      <CompareScreen subtitle="Restaurant comparison dashboard">
        <h1 className="au-h">Access not approved</h1>
        <p className="au-p">Your request for {me.email} wasn&apos;t approved. If you think this is a mistake, contact the EndDay Reports admin at enddayreports.com.</p>
        <button className="au-btn" onClick={logout}>Sign out</button>
      </CompareScreen>
    );
  }

  return (
    <div className="cp-app">
      <header className="cp-top">
        <div className="cp-brand">
          <span className="cp-mark small" aria-hidden="true">ED</span>
          <div>
            <div className="cp-brand-name">EndDay Reports</div>
            <div className="cp-brand-sub">Compare dashboard</div>
          </div>
        </div>
        {me.isSuperAdmin && (
          <nav className="cp-tabs" aria-label="Sections">
            <button className="cp-tab" aria-current={tab === "dashboard" ? "page" : undefined} onClick={() => setTab("dashboard")}>Dashboard</button>
            <button className="cp-tab" aria-current={tab === "access" ? "page" : undefined} onClick={() => setTab("access")}>Manage access</button>
          </nav>
        )}
        <div className="cp-user">
          <span className="cp-user-name" title={me.email}>{me.name || me.email}</span>
          <button className="cp-btn ghost" onClick={logout}>Sign out</button>
        </div>
      </header>
      <main className="cp-main">
        {tab === "access" && me.isSuperAdmin
          ? <CompareAccess />
          : <CompareDashboard restaurants={me.restaurants} isSuperAdmin={me.isSuperAdmin} />}
      </main>
    </div>
  );
}

function RequestAccess({ me, onSent, onSignOut }) {
  const [name, setName] = useState(me.name || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (evt) => {
    evt.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("request", { method: "POST", body: { name: name.trim() } });
      onSent();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <CompareScreen subtitle="Restaurant comparison dashboard">
      <h1 className="au-h">Request access</h1>
      <p className="au-p">You&apos;re signed in as <strong>{me.email}</strong>. Send a request and the EndDay Reports admin will choose which restaurants you can compare.</p>
      <form className="au-stack" onSubmit={send}>
        <div className="au-field">
          <label className="au-label" htmlFor="cp-req-name">Your name</label>
          <input id="cp-req-name" className="au-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </div>
        {error && <div className="au-alert error" role="alert">{error}</div>}
        <button className="au-btn primary" type="submit" disabled={busy || !name.trim()}>{busy && <Spinner />}Send request</button>
        <button className="au-btn" type="button" onClick={onSignOut}>Sign out</button>
      </form>
    </CompareScreen>
  );
}

function Waiting({ me, onCheck, onSignOut }) {
  const [busy, setBusy] = useState(false);
  const check = async () => { setBusy(true); await onCheck(); setBusy(false); };
  return (
    <CompareScreen subtitle="Restaurant comparison dashboard">
      <h1 className="au-h">Waiting for approval</h1>
      <p className="au-p">Thanks, {me.name || me.email}. Your request has been sent. Once the EndDay Reports admin approves it and assigns your restaurants, your dashboard will appear here.</p>
      <div className="au-stack">
        <button className="au-btn primary" onClick={check} disabled={busy}>{busy && <Spinner />}Check again</button>
        <button className="au-btn" onClick={onSignOut}>Sign out</button>
      </div>
    </CompareScreen>
  );
}

function VerifyEmail({ email, onDone, onSignOut }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const resend = async () => {
    try { await sendEmailVerification(auth.currentUser); setNotice(`Verification email sent to ${email}.`); }
    catch { setNotice("Couldn't send the email right now. Try again in a few minutes."); }
  };
  const done = async () => {
    setBusy(true);
    await auth.currentUser?.reload().catch(() => {});
    await onDone();
    setBusy(false);
  };
  return (
    <CompareScreen subtitle="Restaurant comparison dashboard">
      <h1 className="au-h">Verify your email</h1>
      <p className="au-p">{email} is the super-admin login. To protect it, confirm the address first: open the verification link we emailed you, then tap the button below.</p>
      {notice && <div className="au-alert info" role="status">{notice}</div>}
      <div className="au-stack">
        <button className="au-btn primary" onClick={done} disabled={busy}>{busy && <Spinner />}I&apos;ve verified my email</button>
        <button className="au-btn" onClick={resend}>Resend verification email</button>
        <button className="au-btn" onClick={onSignOut}>Sign out</button>
      </div>
    </CompareScreen>
  );
}
