import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icons } from "../icons";
import {
  RECORD_LIMIT, addEmployee, addRecord, cleanEmployeeName, collectRecord, deleteRecord,
  employeeNameProblem, removeEmployee, watchEmployees, watchRecords,
} from "./cateringBoxesData";
import "./cateringBoxes.css";

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const fmtDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

// e.g. "Wed, Dec 23"
const fmtDateShort = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
};

// e.g. "3:42 PM"
const fmtTime = (ms) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

// e.g. "Dec 23, 3:42 PM"
const fmtDateTime = (ms) =>
  new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const MAX_BOXES = 9999;
// The entry's date and time are stamped automatically when it's added.
const blankEntry = () => ({ name: "", phone: "", boxes: "", givenBy: "" });

// US numbers: keep the 10 digits (a leading 1 is dropped), show as (555) 123-4567.
const phoneDigits = (v) => {
  const d = String(v || "").replace(/\D/g, "");
  return (d.length === 11 && d[0] === "1" ? d.slice(1) : d).slice(0, 10);
};
const fmtPhone = (v) => {
  const d = phoneDigits(v);
  if (d.length < 4) return d;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
};

// Deleting an entry needs the manager's report PIN (the one for editing past reports).
const DELETE_PIN = import.meta.env.VITE_REPORT_PIN || "1234";

const parseBoxes = (v) => (/^\d+$/.test(String(v).trim()) ? Number(v) : NaN);

function entryProblems(e) {
  const boxes = parseBoxes(e.boxes);
  return {
    name: !e.name.trim() ? "Required" : e.name.trim().length > 80 ? "80 characters max" : "",
    phone: !e.phone ? "Required" : phoneDigits(e.phone).length !== 10 ? "Enter a 10-digit phone number" : "",
    boxes: e.boxes === "" ? "Required" : !(boxes >= 1 && boxes <= MAX_BOXES) ? "A whole number, 1 or more" : "",
    givenBy: !e.givenBy ? "Required" : "",
  };
}

function EmployeeSelect({ value, onChange, employees, id, compact, ariaLabel }) {
  // A record's name stays selectable even if it isn't on the list.
  const options = value && !employees.includes(value) ? [...employees, value] : employees;
  return (
    <select
      id={id}
      className={`cb-input cb-select${compact ? " compact" : ""}${value ? "" : " placeholder"}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
    >
      <option value="">{compact ? "Select" : "Select employee"}</option>
      {options.map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );
}

function StatusBadge({ status }) {
  return status === "collected"
    ? <span className="cb-badge collected">{Icons.check}Collected</span>
    : <span className="cb-badge pending"><i aria-hidden="true" />Pending</span>;
}

/**
 * Catering box register: log boxes sent out with a catering order, then record
 * who collected them back. Replaces the paper register.
 *
 * onDirtyChange(bool): true while something is typed/selected and not saved,
 * so the app doesn't auto-reload for an update mid-entry.
 */
export default function CateringBoxTracker({ onDirtyChange }) {
  const [records, setRecords] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [loadError, setLoadError] = useState("");

  const [entry, setEntry] = useState(blankEntry);
  const [touched, setTouched] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { type, text }

  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newNameError, setNewNameError] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(""); // name awaiting "Remove?"
  const [removingName, setRemovingName] = useState("");
  const newNameRef = useRef(null);

  const [collectors, setCollectors] = useState({}); // record id -> chosen name
  const [collecting, setCollecting] = useState({}); // record id -> true
  const [rowErrors, setRowErrors] = useState({}); // record id -> message

  const [filterDate, setFilterDate] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");

  useEffect(() => {
    const onErr = (err) => {
      console.error("Catering boxes:", err);
      setLoadError(
        err?.code === "permission-denied"
          ? "This device doesn't have access to the catering register yet. Ask an admin to update the database rules."
          : "Couldn't load the catering register. Check the internet connection."
      );
    };
    const unsubRecords = watchRecords((rows) => { setRecords(rows); setLoadError(""); }, onErr);
    const unsubEmployees = watchEmployees(setEmployees, onErr);
    return () => { unsubRecords(); unsubEmployees(); };
  }, []);

  const dirty =
    !!entry.name.trim() || !!entry.phone || !!entry.boxes || !!entry.givenBy || adding ||
    Object.values(collectors).some(Boolean);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => { if (adding) newNameRef.current?.focus(); }, [adding]);

  const problems = entryProblems(entry);
  const entryValid = !Object.values(problems).some(Boolean);
  const showErr = (k) => touched[k] && problems[k];

  const setField = (k, v) => setEntry((e) => ({ ...e, [k]: v }));
  const touch = (k) => setTouched((t) => ({ ...t, [k]: true }));

  const submitEntry = async (e) => {
    e.preventDefault();
    setTouched({ name: true, phone: true, boxes: true, givenBy: true });
    if (!entryValid || saving) return;
    setSaving(true);
    try {
      await addRecord({ name: entry.name, phone: phoneDigits(entry.phone), date: todayISO(), boxes: parseBoxes(entry.boxes), givenBy: entry.givenBy });
      setNotice({ type: "success", text: `Added ${entry.name.trim()} - ${parseBoxes(entry.boxes)} box${parseBoxes(entry.boxes) === 1 ? "" : "es"}, pending.` });
      setEntry(blankEntry());
      setTouched({});
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Couldn't save the entry. Check the internet connection and try again." });
    }
    setSaving(false);
  };

  const cancelAddName = () => { setAdding(false); setNewName(""); setNewNameError(""); setConfirmRemove(""); };

  const doRemoveName = async (name) => {
    if (removingName) return;
    setRemovingName(name);
    setNewNameError("");
    try {
      await removeEmployee(name);
      if (entry.givenBy === name) setField("givenBy", "");
      setNotice({ type: "success", text: `${name} removed from the employee list.` });
    } catch (err) {
      console.error(err);
      setNewNameError(err.userMessage || "Couldn't remove the name. Try again.");
    }
    setConfirmRemove("");
    setRemovingName("");
  };

  const submitNewName = async (e) => {
    e?.preventDefault();
    if (savingName) return;
    const name = cleanEmployeeName(newName);
    const problem = employeeNameProblem(name, employees);
    if (problem) { setNewNameError(problem); return; }
    setSavingName(true);
    try {
      const saved = await addEmployee(name);
      setField("givenBy", saved);
      cancelAddName();
      setNotice({ type: "success", text: `${saved} added to the employee list.` });
    } catch (err) {
      console.error(err);
      setNewNameError(err.userMessage || "Couldn't save the name. Try again.");
    }
    setSavingName(false);
  };

  const [delTarget, setDelTarget] = useState(null); // record being deleted
  const [delPin, setDelPin] = useState("");
  const [delError, setDelError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const closeDelete = () => { if (deleting) return; setDelTarget(null); setDelPin(""); setDelError(""); };

  const confirmDelete = async (e) => {
    e.preventDefault();
    if (!delTarget || deleting) return;
    if (delPin !== DELETE_PIN) { setDelError("That PIN isn't right. Try again."); setDelPin(""); return; }
    setDeleting(true);
    try {
      await deleteRecord(delTarget.id);
      setNotice({ type: "success", text: `Deleted ${delTarget.name}.` });
      setCollectors((c) => { const n = { ...c }; delete n[delTarget.id]; return n; });
      setDelTarget(null); setDelPin(""); setDelError("");
    } catch (err) {
      console.error(err);
      setDelError("Couldn't delete the entry. Check the internet connection and try again.");
    }
    setDeleting(false);
  };

  useEffect(() => {
    if (!delTarget) return;
    const onKey = (e) => { if (e.key === "Escape") closeDelete(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const collect = async (rec) => {
    const by = collectors[rec.id];
    if (!by || collecting[rec.id]) return;
    setCollecting((c) => ({ ...c, [rec.id]: true }));
    setRowErrors((r) => ({ ...r, [rec.id]: "" }));
    try {
      await collectRecord(rec.id, by);
      setCollectors((c) => { const n = { ...c }; delete n[rec.id]; return n; });
    } catch (err) {
      console.error(err);
      setRowErrors((r) => ({ ...r, [rec.id]: err.userMessage || "Couldn't save. Try again." }));
    }
    setCollecting((c) => { const n = { ...c }; delete n[rec.id]; return n; });
  };

  const inDateScope = useMemo(
    () => (records || []).filter((r) => !filterDate || r.date === filterDate),
    [records, filterDate]
  );
  // Pending entries always on top; each group keeps its newest-first order.
  const visible = inDateScope
    .filter((r) => filterStatus === "all" || r.status === filterStatus)
    .sort((a, b) => (a.status === "collected") - (b.status === "collected"));

  // Boxes still out, across every date (not just the date filter).
  const pending = useMemo(() => {
    const p = { boxes: 0, entries: 0, oldest: "" };
    for (const r of records || []) {
      if (r.status === "collected") continue;
      p.boxes += Number(r.boxes) || 0;
      p.entries += 1;
      if (!p.oldest || r.date < p.oldest) p.oldest = r.date;
    }
    return p;
  }, [records]);

  return (
    <div className="cb-page">
      <header className="cb-head">
        <div>
          <h1 className="cb-title">Catering boxes</h1>
          <p className="cb-lede">Log boxes that go out with a catering order, then record who brought them back.</p>
        </div>
      </header>

      {/* ---- New entry ---- */}
      <form className="cb-card cb-form" onSubmit={submitEntry} noValidate>
        <div className="cb-card-label">New entry</div>
        <div className="cb-fields">
          <div className="cb-field f-name">
            <label htmlFor="cb-name">Catering name</label>
            <input
              id="cb-name" className="cb-input" type="text" maxLength={80} autoComplete="off"
              placeholder="e.g. Patel wedding"
              value={entry.name}
              onChange={(e) => setField("name", e.target.value)}
              onBlur={() => touch("name")}
              aria-invalid={!!showErr("name")}
            />
            {showErr("name") && <span className="cb-err">{problems.name}</span>}
          </div>

          <div className="cb-field f-phone">
            <label htmlFor="cb-phone">Phone number</label>
            <input
              id="cb-phone" className="cb-input" type="tel" inputMode="tel" autoComplete="off"
              placeholder="(555) 123-4567" maxLength={14}
              value={entry.phone}
              onChange={(e) => setField("phone", fmtPhone(e.target.value))}
              onBlur={() => touch("phone")}
              aria-invalid={!!showErr("phone")}
            />
            {showErr("phone") && <span className="cb-err">{problems.phone}</span>}
          </div>



          <div className="cb-field f-boxes">
            <label htmlFor="cb-boxes">No. of boxes</label>
            <input
              id="cb-boxes" className="cb-input" type="text" inputMode="numeric" pattern="[0-9]*"
              autoComplete="off" placeholder="0" maxLength={4}
              value={entry.boxes}
              onChange={(e) => setField("boxes", e.target.value.replace(/\D/g, ""))}
              onBlur={() => touch("boxes")}
              aria-invalid={!!showErr("boxes")}
            />
            {showErr("boxes") && <span className="cb-err">{problems.boxes}</span>}
          </div>

          <div className="cb-field f-given">
            <label htmlFor="cb-given">Who gave the boxes?</label>
            <div className="cb-select-row">
              <EmployeeSelect
                id="cb-given" value={entry.givenBy} employees={employees}
                onChange={(v) => { setField("givenBy", v); touch("givenBy"); }}
              />
              <button
                type="button" className={`cb-icon-btn${adding ? " active" : ""}`}
                onClick={() => (adding ? cancelAddName() : setAdding(true))}
                aria-label="Add or remove employees" aria-expanded={adding} title="Add or remove employees"
              >
                {Icons.plus}
              </button>
            </div>
            {showErr("givenBy") && <span className="cb-err">{problems.givenBy}</span>}
          </div>
        </div>

        {adding && (
          <div className="cb-addname" role="group" aria-label="Employees">
            <div className="cb-addname-head">
              <span className="cb-card-label">Employees</span>
              <span className="cb-addname-hint">Removing a name keeps it on past entries.</span>
            </div>
            <ul className="cb-chips">
              {employees.map((n) => (
                <li key={n} className={`cb-chip${confirmRemove === n ? " confirm" : ""}`}>
                  {confirmRemove === n ? (
                    <>
                      <span>Remove {n}?</span>
                      <button type="button" className="cb-chip-yes" onClick={() => doRemoveName(n)} disabled={!!removingName}>
                        {removingName === n ? "Removing…" : "Remove"}
                      </button>
                      <button type="button" className="cb-chip-no" onClick={() => setConfirmRemove("")} disabled={!!removingName}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <span>{n}</span>
                      <button
                        type="button" className="cb-chip-x" aria-label={`Remove ${n}`} title={`Remove ${n}`}
                        onClick={() => { setConfirmRemove(n); setNewNameError(""); }}
                        disabled={employees.length <= 1 || !!removingName}
                      >
                        ×
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <input
              ref={newNameRef} className="cb-input" type="text" maxLength={30} autoComplete="off"
              placeholder="New employee name"
              value={newName}
              onChange={(e) => { setNewName(e.target.value); setNewNameError(""); }}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitNewName(e);
                if (e.key === "Escape") cancelAddName();
              }}
              aria-invalid={!!newNameError}
              aria-label="New employee name"
            />
            <button type="button" className="cb-btn primary" onClick={submitNewName} disabled={savingName || !newName.trim()}>
              {savingName ? "Saving…" : "Add name"}
            </button>
            <button type="button" className="cb-btn ghost" onClick={cancelAddName}>Close</button>
            {newNameError && <span className="cb-err wide" role="alert">{newNameError}</span>}
          </div>
        )}

        <div className={`cb-preview${entryValid ? " ready" : ""}`} aria-live="polite">
          {entryValid ? (
            <>
              <div className="cb-preview-body">
                <span className="cb-preview-label">Preview</span>
                <div className="cb-preview-line">
                  <strong>{entry.name.trim()}</strong>
                  <span className="cb-sep">·</span>{fmtPhone(entry.phone)}
                  <span className="cb-sep">·</span>Today
                  <span className="cb-sep">·</span>{parseBoxes(entry.boxes)} box{parseBoxes(entry.boxes) === 1 ? "" : "es"}
                  <span className="cb-sep">·</span>Given by {entry.givenBy}
                  <StatusBadge status="pending" />
                </div>
              </div>
              <button type="submit" className="cb-btn primary lg" disabled={saving}>
                {saving ? "Saving…" : "Add to register"}
              </button>
            </>
          ) : (
            <>
              <span className="cb-preview-empty">Fill in all four fields to see a preview.</span>
              <button type="submit" className="cb-btn primary lg" disabled>Add to register</button>
            </>
          )}
        </div>

        {notice && <div className={`cb-notice ${notice.type}`} role="status">{notice.text}</div>}
      </form>

      {/* ---- Pending summary ---- */}
      {records && (
        pending.entries ? (
          <section className="cb-pending" aria-label="Boxes pending">
            <div className="cb-pending-main">
              <span className="cb-pending-num">{pending.boxes}</span>
              <span className="cb-pending-text">
                <strong>{pending.boxes === 1 ? "box" : "boxes"} pending</strong>
                <span>
                  {pending.entries} {pending.entries === 1 ? "catering" : "caterings"} still to collect
                  {" · "}{pending.entries === 1 ? "from" : "oldest from"} {fmtDate(pending.oldest)}
                </span>
              </span>
            </div>
            <button
              type="button" className={`cb-btn sm ${filterStatus === "pending" ? "primary" : "outline"}`}
              onClick={() => setFilterStatus(filterStatus === "pending" ? "all" : "pending")}
              aria-pressed={filterStatus === "pending"}
            >
              {filterStatus === "pending" ? "Show all" : "Show pending"}
            </button>
          </section>
        ) : (
          <section className="cb-pending clear" aria-label="Boxes pending">
            <div className="cb-pending-main">
              <span className="cb-pending-icon">{Icons.check}</span>
              <span className="cb-pending-text">
                <strong>All boxes are back</strong>
                <span>Nothing pending right now.</span>
              </span>
            </div>
          </section>
        )
      )}

      {/* ---- Register ---- */}
      <section className="cb-card cb-register">
        <div className="cb-toolbar">
          <div className="cb-card-label">Register</div>
          <div className="cb-filters">
            <div className="cb-date-filter">
              {/* Looks like a button; the real date input sits invisibly on top
                  so a tap opens the device's own calendar picker. */}
              <label className={`cb-date-pill${filterDate ? " on" : ""}`}>
                <span className="cb-date-pill-icon">{Icons.calendar}</span>
                <span className="cb-date-pill-text">{filterDate ? fmtDateShort(filterDate) : "All dates"}</span>
                <input
                  type="date" value={filterDate} max={todayISO()}
                  onChange={(e) => setFilterDate(e.target.value)}
                  onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* opens natively */ } }}
                  aria-label="Filter by date"
                />
              </label>
              {filterDate ? (
                <button type="button" className="cb-date-clear" onClick={() => setFilterDate("")} aria-label="Show all dates" title="Show all dates">×</button>
              ) : (
                <button type="button" className="cb-btn ghost sm" onClick={() => setFilterDate(todayISO())}>Today</button>
              )}
            </div>
            <div className="cb-seg" role="tablist" aria-label="Filter by status">
              {[["all", "All"], ["pending", "Pending"], ["collected", "Collected"]].map(([k, label]) => (
                <button
                  key={k} type="button" role="tab" aria-selected={filterStatus === k}
                  className={filterStatus === k ? "on" : ""} onClick={() => setFilterStatus(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loadError && <div className="cb-notice error">{loadError}</div>}

        {records === null && !loadError ? (
          <div className="cb-empty"><span className="cb-spinner" aria-label="Loading" /></div>
        ) : visible.length === 0 && !loadError ? (
          <div className="cb-empty">
            <div className="cb-empty-icon">{Icons.box}</div>
            {records?.length
              ? "No entries match these filters."
              : "No catering boxes logged yet. Add the first entry above."}
          </div>
        ) : visible.length > 0 && (
          <div className="cb-table" role="table" aria-label="Catering box register">
            <div className="cb-row cb-thead" role="row">
              <span role="columnheader">Catering name</span>
              <span role="columnheader">Phone</span>
              <span role="columnheader">Date</span>
              <span role="columnheader" className="num">No. of boxes</span>
              <span role="columnheader">Given by</span>
              <span role="columnheader">Collected by</span>
              <span role="columnheader">Status</span>
              <span role="columnheader" className="c-actions"><span className="cb-sr">Delete</span></span>
            </div>
            {visible.map((r) => {
              const done = r.status === "collected";
              return (
                <div key={r.id} className={`cb-row ${done ? "collected" : "pending"}`} role="row">
                  <span role="cell" className="c-name" data-label="Catering">{r.name}</span>
                  <span role="cell" className="c-phone" data-label="Phone">
                    {r.phone ? <a href={`tel:+1${r.phone}`}>{fmtPhone(r.phone)}</a> : <span className="cb-none">—</span>}
                  </span>
                  <span role="cell" className="c-date" data-label="Date">
                    <span>{fmtDate(r.date)}</span>
                    {r.createdMs && (
                      <time className="cb-time" dateTime={new Date(r.createdMs).toISOString()}>{fmtTime(r.createdMs)}</time>
                    )}
                  </span>
                  <span role="cell" className="c-boxes num" data-label="Boxes">{r.boxes}<span className="cb-unit"> {Number(r.boxes) === 1 ? "box" : "boxes"}</span></span>
                  <span role="cell" className="c-given" data-label="Given by">{r.givenBy}</span>
                  <span role="cell" className="c-coll" data-label="Collected by">
                    {done ? (
                      <span className="cb-collected">
                        <span className="cb-collected-by">{r.collectedBy}</span>
                        {r.collectedMs && (
                          <time className="cb-collected-at" dateTime={new Date(r.collectedMs).toISOString()}>
                            {fmtDateTime(r.collectedMs)}
                          </time>
                        )}
                      </span>
                    ) : (
                      <span className="cb-collect">
                        <EmployeeSelect
                          compact value={collectors[r.id] || ""} employees={employees}
                          ariaLabel={`Collected by, for ${r.name}`}
                          onChange={(v) => {
                            setCollectors((c) => ({ ...c, [r.id]: v }));
                            setRowErrors((x) => ({ ...x, [r.id]: "" }));
                          }}
                        />
                        <button
                          type="button" className="cb-btn primary sm"
                          disabled={!collectors[r.id] || !!collecting[r.id] || r.pendingWrite}
                          onClick={() => collect(r)}
                        >
                          {collecting[r.id] ? "Saving…" : "Submit"}
                        </button>
                        {rowErrors[r.id] && <span className="cb-err wide" role="alert">{rowErrors[r.id]}</span>}
                      </span>
                    )}
                  </span>
                  <span role="cell" className="c-status" data-label="Status">
                    <StatusBadge status={r.status} />
                  </span>
                  <span role="cell" className="c-actions">
                    <button
                      type="button" className="cb-del-btn" title="Delete entry" aria-label={`Delete ${r.name}`}
                      onClick={() => { setDelTarget(r); setDelPin(""); setDelError(""); }}
                    >
                      {Icons.trash}
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {records?.length >= RECORD_LIMIT && (
          <p className="cb-foot-note">Showing the latest {RECORD_LIMIT} entries.</p>
        )}
      </section>

      {delTarget && createPortal(
        <div className="cb-overlay" onClick={closeDelete}>
          <form
            className="cb-modal" role="dialog" aria-modal="true" aria-labelledby="cb-del-title"
            onClick={(e) => e.stopPropagation()} onSubmit={confirmDelete}
          >
            <div className="cb-modal-icon">{Icons.trash}</div>
            <h2 id="cb-del-title" className="cb-modal-title">Delete this entry?</h2>
            <div className="cb-modal-entry">
              <strong>{delTarget.name}</strong>
              <span>
                {fmtDate(delTarget.date)} · {delTarget.boxes} box{Number(delTarget.boxes) === 1 ? "" : "es"} · Given by {delTarget.givenBy}
              </span>
              <span>{delTarget.status === "collected" ? `Collected by ${delTarget.collectedBy}` : "Pending"}</span>
            </div>
            <input
              className="cb-input cb-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={10}
              placeholder="PIN" aria-label="Manager PIN" autoFocus
              value={delPin}
              onChange={(e) => { setDelPin(e.target.value); setDelError(""); }}
              aria-invalid={!!delError}
            />
            {delError && <div className="cb-err" role="alert">{delError}</div>}
            <div className="cb-modal-actions">
              <button type="button" className="cb-btn ghost" onClick={closeDelete} disabled={deleting}>Cancel</button>
              <button type="submit" className="cb-btn danger" disabled={deleting || !delPin}>
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}
