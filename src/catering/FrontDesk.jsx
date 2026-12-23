import { useState } from "react";
import { Icons } from "../icons";
import CateringBoxTracker from "./CateringBoxTracker";
import "./cateringBoxes.css";

const VIEWS = [
  { key: "report", label: "Daily report", hint: "Staff passcode", icon: Icons.report },
  { key: "catering", label: "Catering boxes", hint: "Box register", icon: Icons.box },
];

/**
 * The connected device's locked screen: a sidebar to switch between the
 * passcode for the daily report and the catering box register (which needs no
 * passcode). On phones the sidebar becomes a top bar.
 */
// Each device remembers whether its sidebar is collapsed.
const COLLAPSED_KEY = "frontDesk.sidebarCollapsed";
const readCollapsed = () => {
  try { return localStorage.getItem(COLLAPSED_KEY) === "1"; } catch { return false; }
};

export default function FrontDesk({ passcodeScreen, onDirtyChange }) {
  const [view, setView] = useState("report");
  const [collapsed, setCollapsed] = useState(readCollapsed);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try { localStorage.setItem(COLLAPSED_KEY, c ? "0" : "1"); } catch { /* private mode: just this visit */ }
      return !c;
    });
  };

  return (
    <div className="fd-shell">
      <aside className={`fd-side${collapsed ? " collapsed" : ""}`}>
        <nav className="fd-nav" aria-label="Sections">
          {VIEWS.map((v) => (
            <button
              key={v.key} type="button"
              className={`fd-nav-item${view === v.key ? " on" : ""}`}
              aria-current={view === v.key ? "page" : undefined}
              onClick={() => setView(v.key)}
              title={collapsed ? v.label : undefined}
            >
              <span className="fd-nav-icon">{v.icon}</span>
              <span className="fd-nav-text">
                <span className="fd-nav-label">{v.label}</span>
                <span className="fd-nav-hint">{v.hint}</span>
              </span>
            </button>
          ))}
        </nav>
        <button
          type="button" className="fd-collapse" onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
        >
          {Icons.chevronLeft}
        </button>
      </aside>

      <main className={`fd-main ${view}`}>
        {view === "report"
          ? passcodeScreen
          : <CateringBoxTracker onDirtyChange={onDirtyChange} />}
      </main>
    </div>
  );
}
