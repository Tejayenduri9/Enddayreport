// Single source of truth for how sales, tips and tax are calculated.
// Every screen, PDF and email uses these helpers, so all totals agree.
//
// Totals are always rebuilt from the raw channel fields (never the stored
// totalSalesDay / totalRestaurantOnline), so reports saved before a formula
// fix are still counted correctly.

// The sales tax rate differs per restaurant (taxRate in restaurants.js), so
// anything that works out tax takes it as a required argument.

const num = (r, key) => Number(r?.[key]) || 0;

// ---- Per-day helpers ----

export const tipsOf = (r) =>
  num(r, "cashTip") + num(r, "creditCardTip") + num(r, "restaurantOnlineTips");

// restaurantOnline is the settled amount and includes the online tip - net it out.
export const restaurantOnlineNetOf = (r) =>
  num(r, "restaurantOnline") - num(r, "restaurantOnlineTips");

export const onlineSaleOf = (r) =>
  restaurantOnlineNetOf(r) + num(r, "grubhub") + num(r, "doordash") + num(r, "uberEats");

// Gift card redemptions are recorded for reference only — they are NOT
// deducted from in-house sales (the amount is shown on the report, but the
// sale total stands on its own).
export const inHouseSaleOf = (r) =>
  num(r, "cashSale") + num(r, "creditCardSale");

export const saleExclTipOf = (r) =>
  inHouseSaleOf(r) + onlineSaleOf(r) + num(r, "totalCatering");

export const totalIncTipOf = (r) => saleExclTipOf(r) + tipsOf(r);

export const guestsOf = (r) => num(r, "lunchGuests") + num(r, "dinnerGuests");

// ---- Tax-exempt sales ----
// Entered on the daily form: [{ name, taxExemptNumber, paidBy, amount }].
// `paidBy` says which sale channel the exempt sale was rung up in, so that
// channel's taxable amount can be reduced.
export const TAX_EXEMPT_PAID_BY = {
  cash: "Cash",
  creditCard: "Credit Card",
  catering: "Cheque", // reduces Cheques Catering
  restaurantOnline: "Restaurant Online", // no longer offered on the form; kept so older entries still read
};

// What the daily form offers, in order.
export const TAX_EXEMPT_PAID_BY_OPTIONS = ["cash", "creditCard", "catering"];

export const taxExemptEntriesOf = (r) =>
  (Array.isArray(r?.taxExemptEntries) ? r.taxExemptEntries : [])
    .filter((e) => e && (e.name || e.taxExemptNumber || Number(e.amount)));

// Exempt amount per channel. Entries without a known channel (and reports that
// only carry the total, e.g. from the compare API) go under `unassigned`.
export const taxExemptByChannelOf = (r) => {
  const out = { cash: 0, creditCard: 0, restaurantOnline: 0, catering: 0, unassigned: 0 };
  const entries = taxExemptEntriesOf(r);
  if (entries.length === 0) {
    out.unassigned = num(r, "taxExemptAmount");
    return out;
  }
  entries.forEach((e) => {
    const key = e.paidBy in TAX_EXEMPT_PAID_BY ? e.paidBy : "unassigned";
    out[key] += Number(e.amount) || 0;
  });
  return out;
};

export const taxExemptOf = (r) => {
  const ex = taxExemptByChannelOf(r);
  return ex.cash + ex.creditCard + ex.restaurantOnline + ex.catering + ex.unassigned;
};

// The sale channels the tax applies to, before tax-exempt sales are taken out.
// Cash catering is not taxed. Gift cards are NOT subtracted here.
export const taxChannelSaleOf = (r) =>
  num(r, "cashSale") + num(r, "creditCardSale") + onlineSaleOf(r) + num(r, "chequesCatering");

// Each taxed channel with its tax-exempt sales taken out. Recorded sale amounts
// already include tax - except tax-exempt sales, which carry none.
export const taxableChannelsOf = (r) => {
  const ex = taxExemptByChannelOf(r);
  const less = (v, e) => Math.max(0, v - e);
  return {
    cashSale: less(num(r, "cashSale"), ex.cash),
    creditCardSale: less(num(r, "creditCardSale"), ex.creditCard),
    restaurantOnline: less(restaurantOnlineNetOf(r), ex.restaurantOnline),
    grubhub: num(r, "grubhub"),
    doordash: num(r, "doordash"),
    uberEats: num(r, "uberEats"),
    chequesCatering: less(num(r, "chequesCatering"), ex.catering),
    unassigned: ex.unassigned,
  };
};

// The amount the tax applies to: every taxed channel, minus tax-exempt sales.
export const taxableSaleOf = (r) => {
  const c = taxableChannelsOf(r);
  return Math.max(0,
    c.cashSale + c.creditCardSale + c.restaurantOnline + c.grubhub + c.doordash + c.uberEats + c.chequesCatering
    - c.unassigned);
};

// ---- Multi-day summary (weekly / monthly / custom range / daily tax) ----

export function summarizeReports(reports, taxRate) {
  if (!(taxRate >= 0)) throw new Error("summarizeReports needs the restaurant's tax rate");
  const sum = (fn) => reports.reduce((s, r) => s + fn(r), 0);
  const field = (key) => sum((r) => num(r, key));

  const cashSale = field("cashSale");
  const cashTip = field("cashTip");
  const cashCatering = field("cashCatering");
  const creditCardSale = field("creditCardSale");
  const creditCardTip = field("creditCardTip");
  const totalCatering = field("totalCatering");
  const totalSale = sum(saleExclTipOf);
  const totalTips = sum(tipsOf);
  const taxableAmount = sum(taxableSaleOf);
  const tax = taxableAmount * taxRate;

  return {
    cashSale, cashTip, cashCatering, creditCardSale, creditCardTip, totalCatering,
    chequesCatering: field("chequesCatering"),
    totalSettle: field("totalSettle"),
    giftCard: field("giftCard"),
    taxExempt: sum(taxExemptOf),
    // Tax-exempt sales per channel - the tax screens take these out of the
    // channel before showing its tax.
    taxExemptCash: sum((r) => taxExemptByChannelOf(r).cash),
    taxExemptCreditCard: sum((r) => taxExemptByChannelOf(r).creditCard),
    taxExemptOnline: sum((r) => taxExemptByChannelOf(r).restaurantOnline),
    taxExemptCatering: sum((r) => taxExemptByChannelOf(r).catering),
    restaurantOnline: field("restaurantOnline"),
    restaurantOnlineNet: sum(restaurantOnlineNetOf),
    restaurantOnlineTips: field("restaurantOnlineTips"),
    grubhub: field("grubhub"),
    doordash: field("doordash"),
    uberEats: field("uberEats"),
    totalInHouse: sum(inHouseSaleOf),
    totalOnline: sum(onlineSaleOf),
    totalGuests: sum(guestsOf),
    totalSale,
    totalTips,
    totalAmountIncTip: totalSale + totalTips,
    totalCashIncTip: cashSale + cashTip + cashCatering,
    taxableAmount,
    tax,
    netSalesExclTax: totalSale - tax,
  };
}

// ---- Monthly tax audit (Tax Audit dashboard + the month-end email) ----

// One row per calendar day (zero-filled for days without a report), plus totals.
// `labelFor(dateStr)` formats the day label shown in the table/PDF.
export function buildTaxAudit(reports, year, monthIndex, labelFor, taxRate) {
  if (!(taxRate >= 0)) throw new Error("buildTaxAudit needs the restaurant's tax rate");
  const reportsByDate = {};
  reports.forEach((r) => { reportsByDate[r.date] = r; });

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const dayRows = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const r = reportsByDate[dateStr];
    // Tax-exempt sales stay in the sale columns and totals (they're real sales);
    // only the tax is worked out without them. The exempt total gets its own column.
    const ex = taxExemptByChannelOf(r);
    const channelBase = taxChannelSaleOf(r);
    const taxableBase = taxableSaleOf(r);
    dayRows.push({
      dayLabel: labelFor(dateStr),
      dateStr,
      hasData: Boolean(r),
      cashSale: num(r, "cashSale"),
      creditCardSale: num(r, "creditCardSale"),
      restaurantOnline: restaurantOnlineNetOf(r),
      grubhub: num(r, "grubhub"),
      doordash: num(r, "doordash"),
      uberEats: num(r, "uberEats"),
      chequesCatering: num(r, "chequesCatering"),
      cashTip: num(r, "cashTip"),
      creditCardTip: num(r, "creditCardTip"),
      restaurantOnlineTips: num(r, "restaurantOnlineTips"),
      taxExempt: taxExemptOf(r),
      taxExemptCash: ex.cash,
      taxExemptCreditCard: ex.creditCard,
      taxExemptOnline: ex.restaurantOnline,
      taxExemptCatering: ex.catering,
      taxableSale: taxableBase,
      // Tax on the sales minus the tax-exempt part.
      tax: taxableBase * taxRate,
      // Net Total is the plain sum of the sale channels, exempt sales included
      // (Tax is shown alongside for reference only, not subtracted here) - tips
      // get added on top for Grand Total.
      totalWithoutTip: channelBase,
      grandTotal: channelBase + tipsOf(r),
    });
  }

  // Every tax-exempt sale in the month, for the table at the bottom of the audit.
  const exemptRows = [];
  for (const row of dayRows) {
    taxExemptEntriesOf(reportsByDate[row.dateStr]).forEach((e) => {
      const amount = Number(e.amount) || 0;
      exemptRows.push({
        dateStr: row.dateStr,
        dayLabel: row.dayLabel,
        name: e.name || "",
        taxExemptNumber: e.taxExemptNumber || "",
        paidBy: TAX_EXEMPT_PAID_BY[e.paidBy] || "",
        amount,
        // Tax that would have been charged had the sale not been exempt.
        taxNotCharged: amount * taxRate,
      });
    });
  }

  const sum = (key) => dayRows.reduce((s, row) => s + row[key], 0);
  const totalSale = sum("totalWithoutTip");
  const totalTaxExempt = sum("taxExempt");
  const totalTaxableSale = sum("taxableSale");
  const totalTax = sum("tax");
  const restaurantOnline = sum("restaurantOnline");
  const grubhub = sum("grubhub");
  const doordash = sum("doordash");
  const uberEats = sum("uberEats");

  const summary = {
    // Net Sale = all sales (exempt included) minus the tax charged on the taxable part.
    totalSale, totalTaxExempt, totalTaxableSale, totalTax, totalNetSale: totalSale - totalTax,
    cashSale: sum("cashSale"), creditCardSale: sum("creditCardSale"),
    restaurantOnline, grubhub, doordash, uberEats,
    chequesCatering: sum("chequesCatering"),
    taxExemptCash: sum("taxExemptCash"),
    taxExemptCreditCard: sum("taxExemptCreditCard"),
    taxExemptOnline: sum("taxExemptOnline"),
    taxExemptCatering: sum("taxExemptCatering"),
    cashTip: sum("cashTip"), creditCardTip: sum("creditCardTip"), restaurantOnlineTips: sum("restaurantOnlineTips"),
    totalOnline: restaurantOnline + grubhub + doordash + uberEats,
    // Cash Catering excluded per audit rules
    totalCashExclCatering: sum("cashSale") + sum("cashTip"),
    totalCcSettle: sum("creditCardSale") + sum("creditCardTip"),
    totalTips: sum("cashTip") + sum("creditCardTip") + sum("restaurantOnlineTips"),
  };

  return { dayRows, summary, exemptRows };
}
