// Turns raw daily reports from several restaurants into everything the compare
// dashboard shows. All money maths goes through salesMath so the numbers match
// the daily, weekly and monthly reports exactly.
import {
  summarizeReports, saleExclTipOf, totalIncTipOf, guestsOf, inHouseSaleOf, onlineSaleOf,
  restaurantOnlineNetOf, tipsOf,
} from "../salesMath.js";

const num = (r, k) => Number(r?.[k]) || 0;
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const toISO = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseISO = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (s, n) => {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
};
export const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);

/** The equally long period right before [start, end]. */
export function priorRange(start, end) {
  const len = daysBetween(start, end) + 1;
  const prevEnd = addDays(start, -1);
  return { start: addDays(prevEnd, -(len - 1)), end: prevEnd };
}

export function datesIn(start, end) {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

const pct = (cur, prev) => (prev ? ((cur - prev) / Math.abs(prev)) * 100 : null);

/** Headline numbers for one set of reports. */
export function metricsOf(reports, taxRate) {
  const s = summarizeReports(reports, taxRate);
  const days = reports.length;
  let best = null;
  let worst = null;
  for (const r of reports) {
    const total = saleExclTipOf(r);
    if (!best || total > best.total) best = { date: r.date, total };
    if (!worst || total < worst.total) worst = { date: r.date, total };
  }
  return {
    totalSale: s.totalSale,
    totalIncTip: s.totalAmountIncTip,
    inHouse: s.totalInHouse,
    online: s.totalOnline,
    catering: s.totalCatering,
    tips: s.totalTips,
    cashTip: s.cashTip,
    cardTip: s.creditCardTip,
    onlineTip: s.restaurantOnlineTips,
    guests: s.totalGuests,
    perGuest: s.totalGuests ? s.totalSale / s.totalGuests : 0,
    avgDaily: days ? s.totalSale / days : 0,
    days,
    giftCard: s.giftCard,
    tax: s.tax,
    netExclTax: s.netSalesExclTax,
    cash: s.cashSale,
    card: s.creditCardSale,
    website: s.restaurantOnlineNet,
    grubhub: s.grubhub,
    doordash: s.doordash,
    uberEats: s.uberEats,
    best,
    worst,
  };
}

// Rows of the side-by-side table: [key, label, kind]
export const METRIC_ROWS = [
  ["totalSale", "Total sales (excl. tip)", "money"],
  ["totalIncTip", "Total sales (incl. tip)", "money"],
  ["inHouse", "In-house sales", "money"],
  ["online", "Online sales", "money"],
  ["catering", "Catering", "money"],
  ["tips", "Tips (all)", "money"],
  ["cashTip", "  Cash tips", "money"],
  ["cardTip", "  Card tips", "money"],
  ["onlineTip", "  Online tips", "money"],
  ["guests", "Guests", "count"],
  ["perGuest", "Average sale per guest", "money"],
  ["avgDaily", "Average sales per day", "money"],
  ["days", "Days reported", "count"],
  ["giftCard", "Gift cards redeemed", "money"],
  ["tax", "Tax", "money"],
  ["netExclTax", "Net sales (excl. tax)", "money"],
];

export const CHANNELS = [
  ["cash", "Cash"],
  ["card", "Card"],
  ["website", "Website"],
  ["grubhub", "Grubhub"],
  ["doordash", "DoorDash"],
  ["uberEats", "Uber Eats"],
  ["catering", "Catering"],
];

/**
 * @param restaurants [{ key, name, color, taxRate, reports }] — reports cover prior + current range
 * @returns everything the dashboard renders
 */
export function buildAnalysis(restaurants, start, end) {
  const prior = priorRange(start, end);
  const inRange = (r, a, b) => r.date >= a && r.date <= b;

  const rows = restaurants.map((rest) => {
    const current = rest.reports.filter((r) => inRange(r, start, end));
    const previous = rest.reports.filter((r) => inRange(r, prior.start, prior.end));
    const m = metricsOf(current, rest.taxRate);
    const p = metricsOf(previous, rest.taxRate);
    const change = Object.fromEntries(METRIC_ROWS.map(([k]) => [k, pct(m[k], p[k])]));
    return { ...rest, current, previous, metrics: m, prior: p, change };
  });

  const allCurrent = rows.flatMap((r) => r.current);
  const allPrevious = rows.flatMap((r) => r.previous);
  const combinedMetrics = metricsOf(allCurrent, 0);
  const combinedPrior = metricsOf(allPrevious, 0);
  // Restaurants have different tax rates, so combined tax is the sum of each one's own.
  for (const k of ["tax", "netExclTax"]) {
    combinedMetrics[k] = rows.reduce((s, r) => s + r.metrics[k], 0);
    combinedPrior[k] = rows.reduce((s, r) => s + r.prior[k], 0);
  }
  // Per-day averages for the combined column are per restaurant-day, which is misleading;
  // show the sum of each restaurant's daily average instead (what the group makes on an average day).
  combinedMetrics.avgDaily = rows.reduce((s, r) => s + r.metrics.avgDaily, 0);
  combinedPrior.avgDaily = rows.reduce((s, r) => s + r.prior.avgDaily, 0);
  const combined = {
    key: "combined", name: "All restaurants", color: "#334155",
    metrics: combinedMetrics, prior: combinedPrior,
    change: Object.fromEntries(METRIC_ROWS.map(([k]) => [k, pct(combinedMetrics[k], combinedPrior[k])])),
  };

  // Daily trend: one point per date, null where a restaurant has no report.
  const trend = datesIn(start, end).map((date) => {
    const point = { date };
    let total = 0;
    let any = false;
    for (const r of rows) {
      const rep = r.current.find((x) => x.date === date);
      point[r.key] = rep ? Math.round(saleExclTipOf(rep) * 100) / 100 : null;
      if (rep) { total += saleExclTipOf(rep); any = true; }
    }
    point.combined = any ? Math.round(total * 100) / 100 : null;
    return point;
  });

  // Channel breakdown: one row per channel, one value per restaurant.
  const channels = CHANNELS.map(([k, label]) => {
    const row = { channel: label };
    for (const r of rows) row[r.key] = Math.round(r.metrics[k] * 100) / 100;
    return row;
  });

  // Sales mix per restaurant (in-house / online / catering) as amounts.
  const mix = rows.map((r) => ({
    name: r.name, key: r.key,
    inHouse: r.metrics.inHouse, online: r.metrics.online, catering: r.metrics.catering,
  }));

  // Share of combined sales.
  const share = rows.map((r) => ({ name: r.name, key: r.key, color: r.color, value: Math.max(0, r.metrics.totalSale) }));

  // Average sales by weekday (only days with a report count).
  const weekday = DAY_NAMES.map((day) => ({ day }));
  for (const r of rows) {
    const sums = Array(7).fill(0);
    const counts = Array(7).fill(0);
    for (const rep of r.current) {
      const i = (parseISO(rep.date).getDay() + 6) % 7;
      sums[i] += saleExclTipOf(rep);
      counts[i] += 1;
    }
    weekday.forEach((w, i) => { w[r.key] = counts[i] ? Math.round((sums[i] / counts[i]) * 100) / 100 : 0; });
  }

  // Per-day detail table.
  const daily = datesIn(start, end).map((date) => ({
    date,
    values: rows.map((r) => {
      const rep = r.current.find((x) => x.date === date);
      return rep ? {
        sale: saleExclTipOf(rep), incTip: totalIncTipOf(rep), guests: guestsOf(rep),
        inHouse: inHouseSaleOf(rep), online: onlineSaleOf(rep), tips: tipsOf(rep),
        website: restaurantOnlineNetOf(rep), catering: num(rep, "totalCatering"),
      } : null;
    }),
  }));

  return { prior, rows, combined, trend, channels, mix, share, weekday, daily };
}
