import { restaurantTaxRate, restaurantTaxLabel } from "../restaurantConfig.js";
import { useState, useMemo } from "react";
import { generateTaxMonthlyPDF } from "../reportPdfTax";
import { summarizeReports } from "../salesMath";

const fmt = (v) => `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// `exempt` = tax-exempt sales paid through this channel. The tax is worked out
// on the rest only; the exempt amount stays in the sale, so it is added back
// into Net (Net = sale - tax).
const TaxedValue = ({ value, exempt = 0 }) => {
  const taxable = Math.max(0, value - exempt);
  const tax = taxable * restaurantTaxRate;
  const net = value - tax;
  return (
    <span className="ad-taxed-value">
      {fmt(value)}
      {exempt > 0 && <span className="ad-tax-badge">Tax exempt (no {restaurantTaxLabel}): {fmt(exempt)}</span>}
      <span className="ad-tax-badge">-{restaurantTaxLabel} tax{exempt > 0 ? ` on ${fmt(taxable)}` : ""}: {fmt(tax)}</span>
      <span className="ad-tax-badge net">Net: {fmt(net)}</span>
    </span>
  );
};

const monthLabel = (year, month) =>
  new Date(year, month, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

export default function TaxMonthlyReport({ reports }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());

  const monthStart = `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthEnd = `${year}-${String(month + 1).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  const monthReports = useMemo(() => {
    return reports
      .filter((r) => r.date >= monthStart && r.date <= monthEnd)
      .sort((a, b) => (a.date > b.date ? 1 : -1));
  }, [reports, monthStart, monthEnd]);

  const summary = useMemo(() => summarizeReports(monthReports, restaurantTaxRate), [monthReports]);

  const handleDownload = () => {
    const pdfDoc = generateTaxMonthlyPDF({ monthLabel: monthLabel(year, month), summary, dailyReports: monthReports });
    pdfDoc.save(`${monthLabel(year, month)} Tax Report.pdf`);
  };

  const shiftMonth = (delta) => {
    let newMonth = month + delta;
    let newYear = year;
    if (newMonth < 0) { newMonth = 11; newYear -= 1; }
    if (newMonth > 11) { newMonth = 0; newYear += 1; }
    setMonth(newMonth);
    setYear(newYear);
  };

  return (
    <div className="ad-panel">
      <div className="ad-panel-title-row">
        <div className="ad-panel-title">Monthly Report (Tax)</div>
        <div className="ad-week-nav">
          <button className="ad-week-arrow" onClick={() => shiftMonth(-1)}>‹</button>
          <span className="ad-week-range">{monthLabel(year, month)}</span>
          <button className="ad-week-arrow" onClick={() => shiftMonth(1)}>›</button>
        </div>
      </div>

      {monthReports.length === 0 ? (
        <div className="ad-empty-state">No daily reports found for this month.</div>
      ) : (
        <>
          <div className="ad-summary-grid" style={{ marginBottom: "1rem" }}>
            <div className="ad-summary-card">
              <div className="ad-summary-label">Total Sales (incl. Tip)</div>
              <div className="ad-summary-value">{fmt(summary.totalAmountIncTip)}</div>
            </div>
            <div className="ad-summary-card">
              <div className="ad-summary-label">Total Sale (excl. Tip)</div>
              <div className="ad-summary-value">{fmt(summary.totalSale)}</div>
            </div>
            <div className="ad-summary-card">
              <div className="ad-summary-label">Total Tips</div>
              <div className="ad-summary-value">{fmt(summary.totalTips)}</div>
            </div>
            <div className="ad-summary-card">
              <div className="ad-summary-label">Total Guests</div>
              <div className="ad-summary-value">{summary.totalGuests.toLocaleString()}</div>
            </div>
            {summary.taxExempt > 0 && (
              <div className="ad-summary-card">
                <div className="ad-summary-label">Tax Exempt Sales (no tax)</div>
                <div className="ad-summary-value">{fmt(summary.taxExempt)}</div>
              </div>
            )}
            <div className="ad-summary-card">
              <div className="ad-summary-label">Tax ({restaurantTaxLabel})</div>
              <div className="ad-summary-value">{fmt(summary.tax)}</div>
            </div>
            <div className="ad-summary-card primary">
              <div className="ad-summary-label">Net Sales (Tax Removed)</div>
              <div className="ad-summary-value">{fmt(summary.netSalesExclTax)}</div>
            </div>
          </div>

          <div className="ad-week-detail-grid">
            <div className="ad-week-detail-col">
              <div className="ad-detail-section-label">Cash</div>
              <div className="ad-detail-row"><span>Cash Sale</span><TaxedValue value={summary.cashSale} exempt={summary.taxExemptCash} /></div>
              <div className="ad-detail-row"><span>Cash Tip</span><span>{fmt(summary.cashTip)}</span></div>
              <div className="ad-detail-row bold"><span>Total Cash (incl. Tip)</span><span>{fmt(summary.totalCashIncTip)}</span></div>
            </div>
            <div className="ad-week-detail-col">
              <div className="ad-detail-section-label">Credit Card</div>
              <div className="ad-detail-row"><span>Total CC Settle</span><span>{fmt(summary.totalSettle)}</span></div>
              <div className="ad-detail-row"><span>CC Tip</span><span>{fmt(summary.creditCardTip)}</span></div>
              <div className="ad-detail-row bold"><span>CC Sale</span><TaxedValue value={summary.creditCardSale} exempt={summary.taxExemptCreditCard} /></div>
              <div className="ad-detail-row"><span>Gift Card Redeemed</span><span>{fmt(summary.giftCard)}</span></div>
            </div>
            <div className="ad-week-detail-col">
              <div className="ad-detail-section-label">Online</div>
              <div className="ad-detail-row"><span>Restaurant Online (Net)</span><TaxedValue value={summary.restaurantOnlineNet} exempt={summary.taxExemptOnline} /></div>
              <div className="ad-detail-row"><span>Online Tips</span><span>{fmt(summary.restaurantOnlineTips)}</span></div>
              <div className="ad-detail-row"><span>Grubhub</span><TaxedValue value={summary.grubhub} /></div>
              <div className="ad-detail-row"><span>DoorDash</span><TaxedValue value={summary.doordash} /></div>
              <div className="ad-detail-row"><span>Uber Eats</span><TaxedValue value={summary.uberEats} /></div>
            </div>
            <div className="ad-week-detail-col">
              <div className="ad-detail-section-label">Catering</div>
              <div className="ad-detail-row"><span>Cash Catering</span><span>{fmt(summary.cashCatering)}</span></div>
              <div className="ad-detail-row"><span>Cheques Catering</span><TaxedValue value={summary.chequesCatering} exempt={summary.taxExemptCatering} /></div>
              <div className="ad-detail-row bold"><span>Total Catering</span><span>{fmt(summary.totalCatering)}</span></div>
            </div>
          </div>

          <button className="ad-btn" style={{ marginTop: "1rem" }} onClick={handleDownload}>
            ⬇ Download Monthly Tax PDF
          </button>
        </>
      )}
    </div>
  );
}
