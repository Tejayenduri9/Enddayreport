import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from "recharts";
import { api } from "./api";
import { buildAnalysis, priorRange, toISO, parseISO, daysBetween, METRIC_ROWS } from "./analysis";

const PRESETS = [
  ["thisWeek", "This week"],
  ["lastWeek", "Last week"],
  ["thisMonth", "This month"],
  ["lastMonth", "Last month"],
  ["last30", "Last 30 days"],
  ["thisYear", "This year"],
  ["custom", "Custom"],
];
const MAX_DAYS = 366;
const MIX_COLORS = { inHouse: "#334155", online: "#0ea5e9", catering: "#f59e0b" };

function presetRange(key) {
  const now = new Date();
  const today = toISO(now);
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  switch (key) {
    case "thisWeek": return [toISO(monday), today];
    case "lastWeek": return [toISO(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7)), toISO(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 1))];
    case "lastMonth": return [toISO(new Date(now.getFullYear(), now.getMonth() - 1, 1)), toISO(new Date(now.getFullYear(), now.getMonth(), 0))];
    case "last30": return [toISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), today];
    case "thisYear": return [toISO(new Date(now.getFullYear(), 0, 1)), today];
    case "thisMonth":
    default: return [toISO(new Date(now.getFullYear(), now.getMonth(), 1)), today];
  }
}

const money = (v) => `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const compact = (v) => {
  const n = Number(v || 0);
  if (Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(1)}M`;
  if (Math.abs(n) >= 1000) return `$${(n / 1000).toFixed(1)}k`;
  return `$${Math.round(n)}`;
};
const count = (v) => Number(v || 0).toLocaleString("en-US");
// Pie legend label: "Name 54.9%"
const pieLegend = (slices) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  return (name) => {
    const slice = slices.find((x) => x.name === name);
    return total && slice ? `${name} ${((slice.value / total) * 100).toFixed(1)}%` : name;
  };
};
const fmt = (kind, v) => (kind === "count" ? count(v) : money(v));
const shortDay = (iso) => parseISO(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const longDay = (iso) => parseISO(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

// % change vs the previous period. `neutral` shows direction without calling it good or bad.
function Change({ value, neutral = false }) {
  if (value === null || value === undefined || !isFinite(value)) return <span className="cp-change none">—</span>;
  const up = value >= 0;
  const tone = neutral ? "flat" : up ? "up" : "down";
  return <span className={`cp-change ${tone}`}>{up ? "▲" : "▼"} {Math.abs(value).toFixed(1)}%</span>;
}

export default function CompareDashboard({ restaurants, isSuperAdmin }) {
  const [preset, setPreset] = useState("thisMonth");
  const [[start, end], setRange] = useState(() => presetRange("thisMonth"));
  const [draft, setDraft] = useState(() => presetRange("thisMonth"));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(() => new Set());
  const [showDaily, setShowDaily] = useState(false);
  const latestRequest = useRef(0);

  // Fetches the range plus the equally long period before it (for the % changes).
  // Only the newest request is applied, so a slow older one can't overwrite it.
  const load = useCallback(async (s, e) => {
    const id = ++latestRequest.current;
    let next = null;
    let message = "";
    try {
      const prior = priorRange(s, e);
      next = await api(`data?start=${prior.start}&end=${e}`);
    } catch (err) {
      message = err.message;
    }
    if (id !== latestRequest.current) return;
    setData(next);
    setError(message);
    setLoading(false);
  }, []);

  useEffect(() => { load(...presetRange("thisMonth")); }, [load]);

  const showRange = (r) => {
    setRange(r);
    setDraft(r);
    setLoading(true);
    load(r[0], r[1]);
  };

  const choosePreset = (key) => {
    setPreset(key);
    if (key !== "custom") showRange(presetRange(key));
  };

  const applyCustom = () => {
    const [s, e] = draft;
    if (!s || !e) return setError("Pick both a start and an end date.");
    if (s > e) return setError("The start date must be before the end date.");
    if (daysBetween(s, e) + 1 > MAX_DAYS) return setError("Pick a range of one year or less.");
    setError("");
    showRange([s, e]);
  };

  const refresh = () => {
    setLoading(true);
    load(start, end);
  };

  const toggle = (key) => setHidden((h) => {
    const next = new Set(h);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const loaded = useMemo(() => (data?.restaurants || []).filter((r) => !r.error), [data]);
  const broken = useMemo(() => (data?.restaurants || []).filter((r) => r.error), [data]);
  const visible = useMemo(() => loaded.filter((r) => !hidden.has(r.key)), [loaded, hidden]);
  const analysis = useMemo(() => (visible.length ? buildAnalysis(visible, start, end) : null), [visible, start, end]);
  const multi = visible.length > 1;

  const columns = analysis ? (multi ? [...analysis.rows, analysis.combined] : analysis.rows) : [];
  const singleMix = analysis && !multi ? [
    { name: "In-house", value: Math.max(0, analysis.rows[0].metrics.inHouse), color: MIX_COLORS.inHouse },
    { name: "Online", value: Math.max(0, analysis.rows[0].metrics.online), color: MIX_COLORS.online },
    { name: "Catering", value: Math.max(0, analysis.rows[0].metrics.catering), color: MIX_COLORS.catering },
  ] : [];

  const downloadCsv = () => {
    if (!analysis) return;
    const head = ["Date", ...analysis.rows.flatMap((r) => [`${r.name} sales (excl tip)`, `${r.name} incl tip`, `${r.name} guests`, `${r.name} in-house`, `${r.name} online`, `${r.name} tips`])];
    const m2 = (x) => x.toFixed(2);
    const lines = analysis.daily.map((d) => [d.date, ...d.values.flatMap((v) => (v
      ? [m2(v.sale), m2(v.incTip), String(v.guests), m2(v.inHouse), m2(v.online), m2(v.tips)]
      : ["", "", "", "", "", ""]))]);
    const csv = [head, ...lines].map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `compare_${start}_to_${end}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const insights = useMemo(() => {
    if (!analysis) return [];
    const out = [];
    const rows = analysis.rows;
    const byTotal = [...rows].sort((a, b) => b.metrics.totalSale - a.metrics.totalSale);
    if (multi && byTotal[1]?.metrics.totalSale > 0) {
      const lead = ((byTotal[0].metrics.totalSale - byTotal[1].metrics.totalSale) / byTotal[1].metrics.totalSale) * 100;
      out.push(`${byTotal[0].name} led with ${money(byTotal[0].metrics.totalSale)}, ${lead.toFixed(1)}% more than ${byTotal[1].name}.`);
    }
    const c = analysis.combined;
    if (c.change.totalSale !== null) {
      out.push(`${multi ? "Together, sales" : "Sales"} were ${c.change.totalSale >= 0 ? "up" : "down"} ${Math.abs(c.change.totalSale).toFixed(1)}% on the previous ${daysBetween(start, end) + 1} days (${money(c.prior.totalSale)} → ${money(c.metrics.totalSale)}).`);
    }
    const bestDay = rows.filter((r) => r.metrics.best).sort((a, b) => b.metrics.best.total - a.metrics.best.total)[0];
    if (bestDay) out.push(`Best single day: ${bestDay.name} on ${longDay(bestDay.metrics.best.date)} with ${money(bestDay.metrics.best.total)}.`);
    const perGuest = rows.filter((r) => r.metrics.guests > 0).sort((a, b) => b.metrics.perGuest - a.metrics.perGuest);
    if (multi && perGuest.length > 1) out.push(`Highest spend per guest: ${perGuest[0].name} at ${money(perGuest[0].metrics.perGuest)} (vs ${money(perGuest[perGuest.length - 1].metrics.perGuest)}).`);
    const onlineShare = rows.filter((r) => r.metrics.totalSale > 0).map((r) => [r.name, (r.metrics.online / r.metrics.totalSale) * 100]);
    if (onlineShare.length) out.push(`Online share of sales: ${onlineShare.map(([n, p]) => `${n} ${p.toFixed(1)}%`).join(", ")}.`);
    const wk = analysis.weekday;
    for (const r of rows) {
      const best = [...wk].sort((a, b) => b[r.key] - a[r.key])[0];
      if (best && best[r.key] > 0) out.push(`${r.name}'s strongest weekday is ${best.day} (avg ${money(best[r.key])}).`);
    }
    return out;
  }, [analysis, multi, start, end]);

  if (!restaurants?.length) {
    return (
      <div className="cp-panel cp-empty">
        No restaurants are assigned to you yet. The EndDay Reports admin will add them — check back soon.
      </div>
    );
  }

  return (
    <div className="cp-dash">
      <section className="cp-panel cp-toolbar">
        <div className="cp-chips" role="group" aria-label="Date range">
          {PRESETS.map(([k, label]) => (
            <button key={k} className="cp-chip" aria-pressed={preset === k} onClick={() => choosePreset(k)}>{label}</button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="cp-custom">
            <label>From <input type="date" value={draft[0]} onChange={(e) => setDraft([e.target.value, draft[1]])} /></label>
            <label>To <input type="date" value={draft[1]} onChange={(e) => setDraft([draft[0], e.target.value])} /></label>
            <button className="cp-btn primary" onClick={applyCustom}>Apply</button>
          </div>
        )}
        <div className="cp-range-line">
          <strong>{longDay(start)} – {longDay(end)}</strong>
          <span className="cp-muted"> · compared with {data ? `${shortDay(priorRange(start, end).start)} – ${shortDay(priorRange(start, end).end)}` : "the previous period"}</span>
        </div>
        <div className="cp-chips" role="group" aria-label="Restaurants">
          {restaurants.map((r) => (
            <button key={r.key} className="cp-chip rest" aria-pressed={!hidden.has(r.key)} style={{ "--dot": r.color }} onClick={() => toggle(r.key)}>
              <span className="cp-dot" aria-hidden="true" />{r.name}
            </button>
          ))}
          <button className="cp-btn ghost" onClick={refresh} disabled={loading}>{loading ? "Loading…" : "Refresh"}</button>
          <button className="cp-btn ghost" onClick={downloadCsv} disabled={!analysis}>Download CSV</button>
        </div>
      </section>

      {error && <div className="cp-alert error" role="alert">{error}</div>}
      {broken.map((r) => (
        <div key={r.key} className="cp-alert warn">
          {r.name}: {isSuperAdmin ? r.error : "this restaurant's data couldn't be loaded right now. Please try again later."}
        </div>
      ))}

      {loading && !analysis && <div className="cp-panel cp-center"><span className="au-spinner dark" /></div>}

      {analysis && (
        <div className={loading ? "cp-dim" : undefined}>
          {/* Headline cards */}
          <section className="cp-cards">
            {columns.map((col) => (
              <article key={col.key} className={`cp-panel cp-card ${col.key === "combined" ? "combined" : ""}`} style={{ "--dot": col.color }}>
                <div className="cp-card-name"><span className="cp-dot" aria-hidden="true" />{col.name}</div>
                <div className="cp-card-big">{money(col.metrics.totalSale)}</div>
                <div className="cp-card-sub">Total sales (excl. tip) <Change value={col.change.totalSale} /></div>
                <dl className="cp-card-grid">
                  <div><dt>Incl. tip</dt><dd>{money(col.metrics.totalIncTip)}</dd></div>
                  <div><dt>Guests</dt><dd>{count(col.metrics.guests)}</dd></div>
                  <div><dt>Per guest</dt><dd>{money(col.metrics.perGuest)}</dd></div>
                  <div><dt>Avg / day</dt><dd>{money(col.metrics.avgDaily)}</dd></div>
                  <div><dt>Online</dt><dd>{money(col.metrics.online)}</dd></div>
                  <div><dt>Tips</dt><dd>{money(col.metrics.tips)}</dd></div>
                </dl>
              </article>
            ))}
          </section>

          {insights.length > 0 && (
            <section className="cp-panel">
              <h2 className="cp-h2">Highlights</h2>
              <ul className="cp-insights">{insights.map((t) => <li key={t}>{t}</li>)}</ul>
            </section>
          )}

          {/* Side-by-side table */}
          <section className="cp-panel">
            <h2 className="cp-h2">Side by side</h2>
            <div className="cp-table-wrap">
              <table className="cp-table">
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    {columns.map((c) => <th key={c.key} scope="col" style={{ "--dot": c.color }}><span className="cp-dot" aria-hidden="true" />{c.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {METRIC_ROWS.map(([k, label, kind]) => (
                    <tr key={k} className={label.startsWith("  ") ? "sub" : undefined}>
                      <th scope="row">{label.trim()}</th>
                      {columns.map((c) => (
                        <td key={c.key}>
                          <div>{fmt(kind, c.metrics[k])}</div>
                          {k !== "days" && <Change value={c.change[k]} neutral={k === "giftCard"} />}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th scope="row">Best day</th>
                    {columns.map((c) => <td key={c.key}>{c.metrics.best ? <><div>{money(c.metrics.best.total)}</div><span className="cp-muted small">{shortDay(c.metrics.best.date)}</span></> : "—"}</td>)}
                  </tr>
                  <tr>
                    <th scope="row">Slowest day</th>
                    {columns.map((c) => <td key={c.key}>{c.metrics.worst ? <><div>{money(c.metrics.worst.total)}</div><span className="cp-muted small">{shortDay(c.metrics.worst.date)}</span></> : "—"}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="cp-muted small">Arrows compare with the previous {daysBetween(start, end) + 1} days. Sales exclude tips and match the daily reports.</p>
          </section>

          {/* Daily trend */}
          <section className="cp-panel">
            <h2 className="cp-h2">Daily sales trend</h2>
            <div className="cp-chart">
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={analysis.trend} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="date" tickFormatter={shortDay} tick={{ fontSize: 12 }} minTickGap={24} />
                  <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} width={60} />
                  <Tooltip formatter={(v) => (v === null ? "No report" : money(v))} labelFormatter={longDay} />
                  <Legend />
                  {analysis.rows.map((r) => (
                    <Line key={r.key} type="monotone" dataKey={r.key} name={r.name} stroke={r.color} strokeWidth={2.5} dot={analysis.trend.length <= 45} connectNulls={false} />
                  ))}
                  {multi && <Line type="monotone" dataKey="combined" name="All restaurants" stroke="#94a3b8" strokeDasharray="6 4" strokeWidth={2} dot={false} connectNulls={false} />}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="cp-grid-2">
            {/* Channels */}
            <section className="cp-panel">
              <h2 className="cp-h2">Sales by channel</h2>
              <div className="cp-chart">
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={analysis.channels} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="channel" tick={{ fontSize: 11 }} interval={0} angle={-30} textAnchor="end" height={52} />
                    <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} width={60} />
                    <Tooltip formatter={(v) => money(v)} />
                    <Legend />
                    {analysis.rows.map((r) => <Bar key={r.key} dataKey={r.key} name={r.name} fill={r.color} radius={[4, 4, 0, 0]} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Share */}
            <section className="cp-panel">
              <h2 className="cp-h2">{multi ? "Share of combined sales" : "Sales mix"}</h2>
              <div className="cp-chart">
                <ResponsiveContainer width="100%" height={300}>
                  {multi ? (
                    <PieChart>
                      <Pie data={analysis.share} dataKey="value" nameKey="name" innerRadius="50%" outerRadius="72%" paddingAngle={2}>
                        {analysis.share.map((s) => <Cell key={s.key} fill={s.color} />)}
                      </Pie>
                      <Tooltip formatter={(v) => money(v)} />
                      <Legend formatter={pieLegend(analysis.share)} />
                    </PieChart>
                  ) : (
                    <PieChart>
                      <Pie data={singleMix} dataKey="value" nameKey="name" innerRadius="50%" outerRadius="72%" paddingAngle={2}>
                        {singleMix.map((s) => <Cell key={s.name} fill={s.color} />)}
                      </Pie>
                      <Tooltip formatter={(v) => money(v)} />
                      <Legend formatter={pieLegend(singleMix)} />
                    </PieChart>
                  )}
                </ResponsiveContainer>
              </div>
            </section>

            {/* Mix */}
            <section className="cp-panel">
              <h2 className="cp-h2">In-house vs online vs catering</h2>
              <div className="cp-chart">
                <ResponsiveContainer width="100%" height={Math.max(160, analysis.mix.length * 70 + 60)}>
                  <BarChart data={analysis.mix} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" tickFormatter={compact} tick={{ fontSize: 12 }} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} width={100} />
                    <Tooltip formatter={(v) => money(v)} />
                    <Legend />
                    <Bar dataKey="inHouse" name="In-house" stackId="m" fill={MIX_COLORS.inHouse} />
                    <Bar dataKey="online" name="Online" stackId="m" fill={MIX_COLORS.online} />
                    <Bar dataKey="catering" name="Catering" stackId="m" fill={MIX_COLORS.catering} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Weekday */}
            <section className="cp-panel">
              <h2 className="cp-h2">Average sales by weekday</h2>
              <div className="cp-chart">
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={analysis.weekday} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} width={60} />
                    <Tooltip formatter={(v) => (v ? money(v) : "No reports")} />
                    <Legend />
                    {analysis.rows.map((r) => <Bar key={r.key} dataKey={r.key} name={r.name} fill={r.color} radius={[4, 4, 0, 0]} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="cp-muted small">Average of days with a report. Closed days aren&apos;t counted.</p>
            </section>
          </div>

          {/* Daily detail */}
          <section className="cp-panel">
            <div className="cp-section-head">
              <h2 className="cp-h2">Day by day</h2>
              <button className="cp-btn ghost" onClick={() => setShowDaily((s) => !s)}>{showDaily ? "Hide" : "Show"} table</button>
            </div>
            {showDaily && (
              <div className="cp-table-wrap">
                <table className="cp-table daily">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      {analysis.rows.map((r) => <th key={r.key} scope="col" colSpan={3} style={{ "--dot": r.color }}><span className="cp-dot" aria-hidden="true" />{r.name}</th>)}
                    </tr>
                    <tr className="sub">
                      <th />
                      {analysis.rows.map((r) => [
                        <th key={`${r.key}s`}>Sales</th>, <th key={`${r.key}g`}>Guests</th>, <th key={`${r.key}t`}>Tips</th>,
                      ])}
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.daily.map((d) => (
                      <tr key={d.date}>
                        <th scope="row">{longDay(d.date)}</th>
                        {d.values.map((v, i) => (v ? [
                          <td key={`${i}s`}>{money(v.sale)}</td>, <td key={`${i}g`}>{count(v.guests)}</td>, <td key={`${i}t`}>{money(v.tips)}</td>,
                        ] : [<td key={`${i}x`} colSpan={3} className="cp-muted">—</td>]))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {!loading && data && !visible.length && !broken.length && (
        <div className="cp-panel cp-empty">Turn on at least one restaurant above to see its numbers.</div>
      )}
    </div>
  );
}
