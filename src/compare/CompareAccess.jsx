import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

const STATUS_LABEL = { pending: "Waiting for approval", approved: "Approved", rejected: "Declined" };

const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

/** Super admin: approve people and map each one to the restaurants they can compare. */
export default function CompareAccess() {
  const [users, setUsers] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [error, setError] = useState("");
  const [busyUid, setBusyUid] = useState("");
  const [filter, setFilter] = useState("all");

  const apply = useCallback((data) => {
    setError("");
    setUsers(data.users);
    setRestaurants(data.restaurants);
  }, []);

  const load = () => api("users").then(apply).catch((err) => setError(err.message));

  useEffect(() => {
    let cancelled = false;
    api("users")
      .then((data) => { if (!cancelled) apply(data); })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [apply]);

  const save = async (u, patch) => {
    setBusyUid(u.uid);
    setError("");
    try {
      const res = await api("update", { method: "POST", body: { uid: u.uid, ...patch } });
      setUsers((list) => (patch.remove
        ? list.filter((x) => x.uid !== u.uid)
        : list.map((x) => (x.uid === u.uid ? { ...x, status: res.status, restaurants: res.restaurants } : x))));
    } catch (err) {
      setError(`${u.name || u.email}: ${err.message}`);
    }
    setBusyUid("");
  };

  const toggleRestaurant = (u, key) => {
    const next = u.restaurants.includes(key) ? u.restaurants.filter((k) => k !== key) : [...u.restaurants, key];
    save(u, { restaurants: next });
  };

  const remove = (u) => {
    if (window.confirm(`Remove ${u.name || u.email}'s access to the compare dashboard?`)) save(u, { remove: true });
  };

  if (!users && !error) return <div className="cp-panel cp-center"><span className="au-spinner dark" /></div>;

  const counts = (users || []).reduce((c, u) => ({ ...c, [u.status]: (c[u.status] || 0) + 1 }), {});
  const shown = (users || []).filter((u) => filter === "all" || u.status === filter);

  return (
    <div className="cp-access">
      <div className="cp-section-head">
        <div>
          <h1 className="cp-h1">Manage access</h1>
          <p className="cp-muted">Approve requests and tick the restaurants each person can compare. Changes save straight away.</p>
        </div>
        <button className="cp-btn" onClick={load}>Refresh</button>
      </div>

      {error && <div className="cp-alert error" role="alert">{error}</div>}

      <div className="cp-chips" role="tablist" aria-label="Filter people">
        {[["all", `All (${users?.length || 0})`], ["pending", `Waiting (${counts.pending || 0})`], ["approved", `Approved (${counts.approved || 0})`], ["rejected", `Declined (${counts.rejected || 0})`]].map(([k, label]) => (
          <button key={k} className="cp-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="cp-panel cp-empty">
          {filter === "pending" ? "No requests waiting." : "Nobody here yet. People appear when they request access at /compare."}
        </div>
      ) : (
        <div className="cp-user-list">
          {shown.map((u) => {
            const busy = busyUid === u.uid;
            return (
              <div key={u.uid} className={`cp-panel cp-user-card ${u.status}`}>
                <div className="cp-user-head">
                  <div className="cp-avatar" aria-hidden="true">{(u.name || u.email || "?").slice(0, 1).toUpperCase()}</div>
                  <div className="cp-user-id">
                    <div className="cp-user-title">{u.name || "(no name)"}{u.isSelf && <span className="cp-tag">You</span>}</div>
                    <div className="cp-muted small">{u.email}{u.createdAt && ` · requested ${shortDate(u.createdAt)}`}</div>
                  </div>
                  <span className={`cp-status ${u.status}`}>{STATUS_LABEL[u.status] || u.status}</span>
                </div>

                <div className="cp-map">
                  <div className="cp-map-label">Can see</div>
                  <div className="cp-map-options">
                    {restaurants.map((r) => (
                      <label key={r.key} className={`cp-check ${u.restaurants.includes(r.key) ? "on" : ""}`} style={{ "--dot": r.color }}>
                        <input
                          type="checkbox"
                          checked={u.isSelf || u.restaurants.includes(r.key)}
                          disabled={busy || u.isSelf}
                          onChange={() => toggleRestaurant(u, r.key)}
                        />
                        <span className="cp-dot" aria-hidden="true" />
                        {r.name}
                      </label>
                    ))}
                  </div>
                </div>
                {u.status === "approved" && !u.isSelf && u.restaurants.length === 0 && (
                  <div className="cp-alert warn">Approved, but no restaurants ticked yet — they&apos;ll see an empty dashboard.</div>
                )}

                {!u.isSelf && (
                  <div className="cp-actions">
                    {u.status !== "approved" && <button className="cp-btn primary" disabled={busy} onClick={() => save(u, { status: "approved" })}>Approve</button>}
                    {u.status !== "rejected" && <button className="cp-btn" disabled={busy} onClick={() => save(u, { status: "rejected" })}>{u.status === "approved" ? "Revoke" : "Decline"}</button>}
                    <button className="cp-btn danger" disabled={busy} onClick={() => remove(u)}>Remove</button>
                    {busy && <span className="au-spinner dark" aria-label="Saving" />}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
