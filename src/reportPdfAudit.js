import jsPDF from "jspdf";
import { restaurantLogo as logo, restaurantTheme, restaurantTaxRate, restaurantTaxLabel } from "./restaurantConfig.js";
import { buildTheme } from "./themeUtils.js";
const T = buildTheme(restaurantTheme);

const fmt = (v) => `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtPlain = (v) => Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const HEADERS = ["Date", "Cash Sale", "CC Sale", "Rest.\nOnline", "Grubhub", "DoorDash", "Uber\nEats", "Catering\n(excl. cash)", "Net\nTotal", "Tax\nExempt", "Tax", "Cash Tip", "Credit\nTip", "Online\nTip", "Grand\nTotal"];
const COL_WIDTHS = [46, 36, 36, 36, 32, 32, 32, 40, 38, 32, 32, 32, 32, 32, 40];

/**
 * dayRows: array of { dayLabel, cashSale, creditCardSale, restaurantOnline, grubhub,
 *   doordash, uberEats, chequesCatering, cashTip, creditCardTip, tax, grandTotal, hasData }
 * summary: { totalTaxableSale, totalTax, totalNetSale, cashSale, creditCardSale,
 *   restaurantOnline, grubhub, doordash, uberEats, chequesCatering, cashTip,
 *   creditCardTip, totalCashExclCatering, totalCcSettle }
 */
export function generateAuditPDF({ monthLabel, dayRows, summary, exemptRows = [] }) {
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const cw = pageWidth - margin * 2;
  const totalColW = COL_WIDTHS.reduce((a, b) => a + b, 0);
  const scale = cw / totalColW;
  const colW = COL_WIDTHS.map((w) => w * scale);
  let y;

  // --- Header ---
  const headerH = 38;
  doc.setFillColor(...T.primary);
  doc.rect(0, 0, pageWidth, headerH, "F");

  // compact white card behind the logo, tightly fitted
  const logoCardW = 26, logoCardH = 16;
  const logoCardX = pageWidth / 2 - logoCardW / 2, logoCardY = 4;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(logoCardX, logoCardY, logoCardW, logoCardH, 2, 2, "F");
  try { doc.addImage(logo, "PNG", logoCardX + 2, logoCardY + 2, logoCardW - 4, logoCardH - 4); } catch { /* logo is optional - still build the PDF without it */ }

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold").setFontSize(13);
  doc.text(`MONTHLY AUDIT REPORT - ${monthLabel.toUpperCase()}`, pageWidth / 2, logoCardY + logoCardH + 10, { align: "center" });

  y = headerH + 10;

  // --- Summary strip ---
  const hasExempt = summary.totalTaxExempt > 0;
  const sumLabels = [
    ...(hasExempt ? ["Total Sale", `Tax Exempt (No ${restaurantTaxLabel})`] : []),
    "Total Taxable Sale", `Total Tax (${restaurantTaxLabel})`, "Net Sale (Tax Removed)",
  ];
  const sumValues = [
    ...(hasExempt ? [fmt(summary.totalSale), fmt(summary.totalTaxExempt)] : []),
    fmt(summary.totalTaxableSale), fmt(summary.totalTax), fmt(summary.totalNetSale),
  ];
  const sumW = cw / sumLabels.length;
  let sx = margin;
  sumLabels.forEach((label, i) => {
    doc.setFillColor(...T.secondary);
    doc.setDrawColor(...T.primaryAccent);
    doc.rect(sx, y, sumW - 4, 20, "FD");
    doc.setTextColor(...T.primaryAccent);
    doc.setFont("helvetica", "normal").setFontSize(8);
    doc.text(label, sx + (sumW - 4) / 2, y + 7, { align: "center" });
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold").setFontSize(12);
    doc.text(sumValues[i], sx + (sumW - 4) / 2, y + 15, { align: "center" });
    sx += sumW;
  });
  y += 30;

  // --- Cash / Credit Card / Online / Catering breakdown ---
  // The tax is on the sale minus its tax-exempt part; the exempt part stays in
  // the sale, so Net = sale - tax.
  const taxOf = (v, exempt = 0) => Math.max(0, v - exempt) * restaurantTaxRate;
  const netOf = (v, exempt = 0) => v - taxOf(v, exempt);
  const colGap = 4;
  const breakdownColW = (cw - colGap * 3) / 4;
  const bxStart = margin;

  const drawBreakdownCol = (x, title, rows) => {
    let by = y;
    doc.setFont("helvetica", "bold").setFontSize(9);
    doc.setTextColor(...T.primary);
    doc.text(title, x, by);
    by += 3;
    doc.setDrawColor(230, 200, 170);
    doc.line(x, by, x + breakdownColW - colGap, by);
    by += 5;

    rows.forEach(({ label, value, taxed, bold, exempt = 0 }) => {
      doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(8);
      doc.setTextColor(40, 40, 40);
      doc.text(label, x, by);
      doc.text(fmt(value), x + breakdownColW - colGap, by, { align: "right" });
      by += 5;
      if (taxed) {
        doc.setFont("helvetica", "normal").setFontSize(6.5);
        doc.setTextColor(196, 130, 60);
        if (exempt > 0) {
          doc.text(`Tax exempt (no ${restaurantTaxLabel}): ${fmt(exempt)}`, x + breakdownColW - colGap, by, { align: "right" });
          by += 3.8;
          doc.text(`-${restaurantTaxLabel} tax on ${fmt(value - exempt)}: ${fmt(taxOf(value, exempt))}`, x + breakdownColW - colGap, by, { align: "right" });
        } else {
          doc.text(`-${restaurantTaxLabel} tax: ${fmt(taxOf(value))}`, x + breakdownColW - colGap, by, { align: "right" });
        }
        by += 3.8;
        doc.setTextColor(60, 130, 70);
        doc.text(`Net: ${fmt(netOf(value, exempt))}`, x + breakdownColW - colGap, by, { align: "right" });
        by += 5.5;
      }
    });
    return by;
  };

  const colBottoms = [
    drawBreakdownCol(bxStart, "CASH", [
      { label: "Cash Sale", value: summary.cashSale, taxed: true, exempt: summary.taxExemptCash },
      { label: "Cash Tip", value: summary.cashTip },
      { label: "Total Cash", value: summary.totalCashExclCatering, bold: true },
    ]),
    drawBreakdownCol(bxStart + (breakdownColW + colGap), "CREDIT CARD", [
      { label: "Total CC Settle", value: summary.totalCcSettle },
      { label: "CC Tip", value: summary.creditCardTip },
      { label: "CC Sale", value: summary.creditCardSale, taxed: true, bold: true, exempt: summary.taxExemptCreditCard },
    ]),
    drawBreakdownCol(bxStart + (breakdownColW + colGap) * 2, "ONLINE", [
      { label: "Restaurant Online", value: summary.restaurantOnline, taxed: true, exempt: summary.taxExemptOnline },
      { label: "Online Tips", value: summary.restaurantOnlineTips },
      { label: "Grubhub", value: summary.grubhub, taxed: true },
      { label: "DoorDash", value: summary.doordash, taxed: true },
      { label: "Uber Eats", value: summary.uberEats, taxed: true },
    ]),
    drawBreakdownCol(bxStart + (breakdownColW + colGap) * 3, "CATERING", [
      { label: "Catering", value: summary.chequesCatering, taxed: true, bold: true, exempt: summary.taxExemptCatering },
    ]),
  ];

  y = Math.max(...colBottoms) + 6;

  const HEADER_H = 12;
  const ROW_H = 9;

  // "Sep 1st, 2026, Tuesday" -> ["Sep 1st, 2026", "Tuesday"] so the Date
  // column can wrap onto two lines instead of overflowing past its border.
  const splitDateLabel = (label) => {
    const idx = label.lastIndexOf(", ");
    if (idx === -1) return [label];
    return [label.slice(0, idx), label.slice(idx + 2)];
  };

  const drawHeaderRow = () => {
    let hx = margin;
    HEADERS.forEach((h, i) => {
      doc.setFillColor(...T.secondary);
      doc.setDrawColor(150, 150, 150);
      doc.rect(hx, y, colW[i], HEADER_H, "FD");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold").setFontSize(7);
      const lines = h.split("\n");
      if (lines.length === 1) {
        doc.text(lines[0], hx + colW[i] / 2, y + HEADER_H / 2 + 1.5, { align: "center" });
      } else {
        doc.text(lines[0], hx + colW[i] / 2, y + HEADER_H / 2 - 1, { align: "center" });
        doc.text(lines[1], hx + colW[i] / 2, y + HEADER_H / 2 + 4, { align: "center" });
      }
      hx += colW[i];
    });
    y += HEADER_H;
  };

  drawHeaderRow();

  dayRows.forEach((row) => {
    if (y > pageHeight - 25) {
      doc.addPage("landscape");
      y = 15;
      drawHeaderRow();
    }
    const cells = [
      row.dayLabel, fmtPlain(row.cashSale), fmtPlain(row.creditCardSale), fmtPlain(row.restaurantOnline),
      fmtPlain(row.grubhub), fmtPlain(row.doordash), fmtPlain(row.uberEats), fmtPlain(row.chequesCatering),
      fmtPlain(row.totalWithoutTip), fmtPlain(row.taxExempt), fmtPlain(row.tax), fmtPlain(row.cashTip), fmtPlain(row.creditCardTip),
      fmtPlain(row.restaurantOnlineTips), fmtPlain(row.grandTotal),
    ];
    let cx = margin;
    const grey = row.hasData ? 255 : 248;
    cells.forEach((val, i) => {
      doc.setDrawColor(215, 215, 215);
      doc.setFillColor(grey, grey, grey);
      doc.rect(cx, y, colW[i], ROW_H, "FD");
      doc.setFont("helvetica", i === 0 ? "bold" : "normal").setFontSize(7);
      const textGrey = row.hasData ? 40 : 195;
      doc.setTextColor(row.hasData && i === 0 ? 140 : textGrey, row.hasData && i === 0 ? 55 : textGrey, row.hasData && i === 0 ? 0 : textGrey);
      if (i === 0) {
        const lines = splitDateLabel(String(val));
        if (lines.length === 1) {
          doc.text(lines[0], cx + colW[i] / 2, y + ROW_H / 2 + 1.4, { align: "center" });
        } else {
          doc.text(lines[0], cx + colW[i] / 2, y + ROW_H / 2 - 0.8, { align: "center" });
          doc.text(lines[1], cx + colW[i] / 2, y + ROW_H / 2 + 3.4, { align: "center" });
        }
      } else {
        doc.text(String(val), cx + colW[i] / 2, y + ROW_H / 2 + 1.4, { align: "center" });
      }
      cx += colW[i];
    });
    y += ROW_H;
  });

  // Totals row
  if (y > pageHeight - 25) { doc.addPage("landscape"); y = 15; drawHeaderRow(); }
  const t = dayRows.reduce(
    (acc, r) => ({
      cashSale: acc.cashSale + r.cashSale,
      creditCardSale: acc.creditCardSale + r.creditCardSale,
      restaurantOnline: acc.restaurantOnline + r.restaurantOnline,
      grubhub: acc.grubhub + r.grubhub,
      doordash: acc.doordash + r.doordash,
      uberEats: acc.uberEats + r.uberEats,
      chequesCatering: acc.chequesCatering + r.chequesCatering,
      totalWithoutTip: acc.totalWithoutTip + r.totalWithoutTip,
      taxExempt: acc.taxExempt + r.taxExempt,
      cashTip: acc.cashTip + r.cashTip,
      creditCardTip: acc.creditCardTip + r.creditCardTip,
      restaurantOnlineTips: acc.restaurantOnlineTips + r.restaurantOnlineTips,
      tax: acc.tax + r.tax,
      grandTotal: acc.grandTotal + r.grandTotal,
    }),
    { cashSale: 0, creditCardSale: 0, restaurantOnline: 0, grubhub: 0, doordash: 0, uberEats: 0, chequesCatering: 0, totalWithoutTip: 0, taxExempt: 0, cashTip: 0, creditCardTip: 0, restaurantOnlineTips: 0, tax: 0, grandTotal: 0 }
  );
  const totalCells = ["TOTAL", fmtPlain(t.cashSale), fmtPlain(t.creditCardSale), fmtPlain(t.restaurantOnline), fmtPlain(t.grubhub), fmtPlain(t.doordash), fmtPlain(t.uberEats), fmtPlain(t.chequesCatering), fmtPlain(t.totalWithoutTip), fmtPlain(t.taxExempt), fmtPlain(t.tax), fmtPlain(t.cashTip), fmtPlain(t.creditCardTip), fmtPlain(t.restaurantOnlineTips), fmtPlain(t.grandTotal)];
  let tx2 = margin;
  totalCells.forEach((val, i) => {
    doc.setDrawColor(...T.primaryBorder);
    doc.setFillColor(...T.primaryLight);
    doc.rect(tx2, y, colW[i], 8, "FD");
    doc.setFont("helvetica", "bold").setFontSize(7.5);
    doc.setTextColor(...T.primaryDark);
    doc.text(String(val), tx2 + colW[i] / 2, y + 5.3, { align: "center" });
    tx2 += colW[i];
  });
  y += 8;

  // --- Tax-exempt sales: every exempt sale in the month, at the bottom ---
  if (exemptRows.length > 0) {
    const exHeaders = ["Date", "Name", "Tax Exempt Number", "Paid By", "Tax Exempt Amount", `${restaurantTaxLabel} Tax Not Charged`];
    const exW = [cw * 0.17, cw * 0.27, cw * 0.16, cw * 0.14, cw * 0.13, cw * 0.13];
    const drawExRow = (cells, style) => {
      let ex = margin;
      cells.forEach((val, i) => {
        if (style === "header") {
          doc.setFillColor(...T.secondary);
          doc.setDrawColor(150, 150, 150);
          doc.setTextColor(255, 255, 255);
          doc.setFont("helvetica", "bold").setFontSize(7);
        } else if (style === "total") {
          doc.setFillColor(...T.primaryLight);
          doc.setDrawColor(...T.primaryBorder);
          doc.setTextColor(...T.primaryDark);
          doc.setFont("helvetica", "bold").setFontSize(7.5);
        } else {
          doc.setFillColor(255, 255, 255);
          doc.setDrawColor(215, 215, 215);
          doc.setTextColor(40, 40, 40);
          doc.setFont("helvetica", "normal").setFontSize(7);
        }
        doc.rect(ex, y, exW[i], 8, "FD");
        const text = doc.splitTextToSize(String(val), exW[i] - 3)[0] || "";
        doc.text(text, ex + exW[i] / 2, y + 5.3, { align: "center" });
        ex += exW[i];
      });
      y += 8;
    };
    const newPageIfNeeded = (needed) => {
      if (y + needed > pageHeight - 15) { doc.addPage("landscape"); y = 15; return true; }
      return false;
    };

    newPageIfNeeded(30);
    y += 6;
    doc.setFont("helvetica", "bold").setFontSize(10);
    doc.setTextColor(...T.primary);
    doc.text(`TAX EXEMPT SALES - ${monthLabel.toUpperCase()}`, margin, y);
    y += 4;
    drawExRow(exHeaders, "header");
    exemptRows.forEach((e) => {
      if (newPageIfNeeded(8)) drawExRow(exHeaders, "header");
      drawExRow([e.dayLabel, e.name, e.taxExemptNumber, e.paidBy, fmtPlain(e.amount), fmtPlain(e.taxNotCharged)]);
    });
    newPageIfNeeded(8);
    const taxNotCharged = exemptRows.reduce((s, e) => s + e.taxNotCharged, 0);
    drawExRow(["TOTAL", "", "", "", fmtPlain(summary.totalTaxExempt), fmtPlain(taxNotCharged)], "total");
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFillColor(...T.primary);
    doc.rect(0, pageHeight - 8, pageWidth, 8, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "normal").setFontSize(6.5);
    doc.text(`© ${new Date().getFullYear()} EndDay Reports • enddayreports.com`, pageWidth / 2, pageHeight - 3, { align: "center" });
  }

  return doc;
}