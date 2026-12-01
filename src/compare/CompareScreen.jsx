import "../auth.css";

// Front-door layout for the compare page, using the shared auth styles but with
// EndDay Reports branding instead of a single restaurant's.
export function CompareScreen({ subtitle, children }) {
  return (
    <div className="au-screen">
      <main className="au-card">
        <header className="au-head">
          <div className="au-logo cp-mark" aria-hidden="true">ED</div>
          <div className="au-title">EndDay Reports</div>
          {subtitle && <div className="au-sub">{subtitle}</div>}
        </header>
        <div className="au-body">{children}</div>
      </main>
    </div>
  );
}
