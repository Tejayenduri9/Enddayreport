import jsPDF from "jspdf";
import { restaurantLogo as logo, restaurantTheme } from "./restaurantConfig.js";
import { buildTheme } from "./themeUtils.js";
const T = buildTheme(restaurantTheme);
import { totalIncTipOf } from "./salesMath";

const fmt = (v) => `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const shortDate = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const ordinalSuffix = (n) => {
  const j = n % 10;
  const k = n % 100;
  if (j === 1 && k !== 11) return "st";
  if (j === 2 && k !== 12) return "nd";
  if (j === 3 && k !== 13) return "rd";
  return "th";
};

// e.g. "Jul 31st, 2026, Friday" - used for per-day rows in the Daily Breakdown table
const fullDateLabel = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const month = date.toLocaleDateString("en-US", { month: "short" });
  const weekday = date.toLocaleDateString("en-US", { weekday: "long" });
  return `${month} ${d}${ordinalSuffix(d)}, ${y}, ${weekday}`;
};

function buildReportPDF({ title, subtitle, summary, dailyReports, totalLabel, rangeStart, rangeEnd, closedDay = null }) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const cw = pageWidth - margin * 2;
  let y = 42;

  doc.setFillColor(...T.primary);
  doc.rect(0, 0, pageWidth, 36, "F");
  try { doc.addImage(logo, "PNG", pageWidth / 2 - 14, 3, 28, 14); } catch { /* logo is optional - still build the PDF without it */ }
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold").setFontSize(11);
  doc.text(title, pageWidth / 2, 23, { align: "center" });
  doc.setFont("helvetica", "normal").setFontSize(8.5);
  doc.text(subtitle, pageWidth / 2, 31, { align: "center" });

  const secHeader = (label) => {
    doc.setFillColor(...T.secondary);
    doc.rect(margin, y, cw, 7, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold").setFontSize(8);
    doc.text(label, margin + cw / 2, y + 5, { align: "center" });
    y += 7;
  };

  const row = (label, value, bold = false) => {
    doc.setDrawColor(...T.primaryBorder);
    doc.setFillColor(bold ? 235 : 255, bold ? 245 : 255, bold ? 235 : 255);
    doc.rect(margin, y, cw, 6, bold ? "FD" : "D");
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(8);
    doc.setTextColor(bold ? 26 : 60, bold ? 61 : 60, bold ? 43 : 60);
    doc.text(String(label), margin + 2, y + 4.5);
    doc.text(String(value), margin + cw - 2, y + 4.5, { align: "right" });
    y += 6;
  };

  secHeader("CASH");
  row("Cash Sale", fmt(summary.cashSale));
  row("Cash Tip", fmt(summary.cashTip));
  row("Cash Catering", fmt(summary.cashCatering));
  row("Total Cash (incl. Tip)", fmt(summary.totalCashIncTip), true);
  y += 2;

  secHeader("CREDIT CARD");
  row("Total CC Settle", fmt(summary.totalSettle));
  row("CC Tip", fmt(summary.creditCardTip));
  row("CC Sale", fmt(summary.creditCardSale), true);
  y += 2;

  secHeader("ONLINE SALES");
  row("Restaurant Online", fmt(summary.restaurantOnline));
  row("Online Tips", fmt(summary.restaurantOnlineTips));
  row("Grubhub", fmt(summary.grubhub));
  row("DoorDash", fmt(summary.doordash));
  row("Uber Eats", fmt(summary.uberEats));
  row("Total Online", fmt(summary.totalOnline), true);
  y += 2;

  secHeader("CATERING");
  row("Cash Catering", fmt(summary.cashCatering));
  row("Cheques Catering", fmt(summary.chequesCatering));
  row("Total Catering", fmt(summary.totalCatering), true);
  y += 2;

  secHeader("GUESTS");
  row("Total Guests (Lunch + Dinner)", summary.totalGuests);
  y += 2;

  secHeader(totalLabel.sectionTitle);
  row("Gift Card Redeemed", fmt(summary.giftCard));
  row("Total Sale (excl. Tip)", fmt(summary.totalSale));
  row("Total Tips (Cash + CC + Online)", fmt(summary.totalTips));
  row("Total Amount (incl. Tip)", fmt(summary.totalAmountIncTip), true);
  y += 4;

  doc.setFillColor(...T.primary);
  doc.rect(margin, y, cw, 12, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold").setFontSize(12);
  doc.text(totalLabel.bannerTitle, margin + 4, y + 8);
  doc.text(fmt(summary.totalAmountIncTip), margin + cw - 3, y + 8, { align: "right" });
  y += 18;

  // Build the list of day rows. When a date range is given (weekly / custom),
  // fill every day in the range so missing days show as "—". Otherwise (monthly)
  // just list whatever reports were passed in.
  const byDate = {};
  (dailyReports || []).forEach((r) => { byDate[r.date] = r; });
  let dayIsos = [];
  if (rangeStart && rangeEnd) {
    const [sy, sm, sd] = rangeStart.split("-").map(Number);
    const [ey, em, ed] = rangeEnd.split("-").map(Number);
    const end = new Date(ey, em - 1, ed);
    for (let cur = new Date(sy, sm - 1, sd); cur <= end; cur.setDate(cur.getDate() + 1)) {
      const iso = `${cur.getFullYear()}-${String(cur.getMonth()+1).padStart(2,'0')}-${String(cur.getDate()).padStart(2,'0')}`;
      // Usual closed day with no report: restaurant was closed, so leave it out.
      // If they opened that day and submitted, the row is shown and counted.
      if (closedDay != null && cur.getDay() === closedDay && !byDate[iso]) continue;
      dayIsos.push(iso);
    }
  } else {
    dayIsos = (dailyReports || []).map((r) => r.date);
  }

  if (dayIsos.length) {
    if (y > pageHeight - 40) { doc.addPage(); y = 15; }
    secHeader("DAILY BREAKDOWN");
    const colDate = Math.floor(cw * 0.42);
    const colGuests = Math.floor(cw * 0.24);
    const cols = [colDate, colGuests, cw - colDate - colGuests];
    let hx = margin;
    ["Date", "Guests", "Total Sales (incl. Tip)"].forEach((h, i) => {
      doc.setFillColor(...T.primaryLight);
      doc.setDrawColor(...T.primaryBorder);
      doc.rect(hx, y, cols[i], 6, "FD");
      doc.setTextColor(...T.primaryDark);
      doc.setFont("helvetica", "bold").setFontSize(7);
      doc.text(h, hx + cols[i] / 2, y + 4.5, { align: "center" });
      hx += cols[i];
    });
    y += 6;

    dayIsos.forEach((iso) => {
      const r = byDate[iso];
      if (y > pageHeight - 20) { doc.addPage(); y = 15; }
      const cells = [
        fullDateLabel(iso),
        r ? String((Number(r.lunchGuests) || 0) + (Number(r.dinnerGuests) || 0)) : "—",
        r ? fmt(totalIncTipOf(r)) : "—",
      ];
      const noData = !r;
      let dx = margin;
      cells.forEach((val, i) => {
        doc.setFillColor(...(noData ? [245, 245, 245] : [255, 255, 255]));
        doc.setDrawColor(200, 200, 200);
        doc.rect(dx, y, cols[i], 6, noData ? "FD" : "D");
        doc.setFont("helvetica", "normal").setFontSize(i === 0 ? 6.5 : 7.5)
           .setTextColor(noData ? 160 : 50, noData ? 160 : 50, noData ? 160 : 50);
        doc.text(val, dx + cols[i] / 2, y + 4.5, { align: "center" });
        dx += cols[i];
      });
      y += 6;
    });
  }

  doc.setFillColor(...T.primary);
  doc.rect(0, pageHeight - 10, pageWidth, 10, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "normal").setFontSize(7);
  doc.text(`© ${new Date().getFullYear()} EndDay Reports • enddayreports.com • All Rights Reserved`, pageWidth / 2, pageHeight - 4, { align: "center" });

  return doc;
}

/**
 * Builds a weekly summary PDF from an aggregated `summary` object
 * (see WeeklyReport.jsx for the shape) plus the week's date range and
 * the list of daily reports included.
 */
export function generateWeeklyPDF({ weekStart, weekEnd, summary, dailyReports, closedDay = null }) {
  return buildReportPDF({
    title: "WEEKLY SALES REPORT",
    subtitle: `${shortDate(weekStart)} — ${shortDate(weekEnd)}`,
    summary,
    dailyReports,
    rangeStart: weekStart,
    rangeEnd: weekEnd,
    closedDay,
    totalLabel: { sectionTitle: "WEEKLY TOTALS", bannerTitle: "TOTAL SALES OF THE WEEK (INCL. TIP)" },
  });
}

/**
 * Same layout as generateWeeklyPDF, but for a full calendar month.
 */
export function generateMonthlyPDF({ monthLabel, summary, dailyReports }) {
  return buildReportPDF({
    title: "MONTHLY SALES REPORT",
    subtitle: monthLabel,
    summary,
    dailyReports,
    totalLabel: { sectionTitle: "MONTHLY TOTALS", bannerTitle: "TOTAL SALES OF THE MONTH (INCL. TIP)" },
  });
}

/**
 * Same layout again, for an arbitrary custom date range.
 */
export function generateCustomRangePDF({ rangeStart, rangeEnd, summary, dailyReports }) {
  return buildReportPDF({
    title: "SALES REPORT",
    subtitle: `${shortDate(rangeStart)} — ${shortDate(rangeEnd)}`,
    summary,
    dailyReports,
    rangeStart,
    rangeEnd,
    totalLabel: { sectionTitle: "RANGE TOTALS", bannerTitle: "TOTAL SALES OF THE RANGE (INCL. TIP)" },
  });
}