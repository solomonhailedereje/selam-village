/* ======================================================================
 * Finance (finance officer and admin; the owner reads it too).
 * One month at a time: how the company is doing, what is owed to the government, profit by dish,
 * the store against the bar and kitchen, what customers owe and what the company has to pay.
 *
 * Ethiopian rules used (check them with your accountant; laws change):
 *  - VAT 15% (VAT Proclamation No. 1341/2024): declared and paid monthly, by the end of the next month.
 *    VAT to pay = VAT collected on sales − VAT paid on purchases (from suppliers' VAT invoices).
 *  - Employment income tax (Income Tax Amendment Proclamation No. 1395/2025, from July 2025), on the monthly salary:
 *    0–2,000: 0% · 2,001–4,000: 15% · 4,001–7,000: 20% · 7,001–10,000: 25% · 10,001–14,000: 30% · above 14,000: 35%.
 *    Withheld by the employer and paid within 30 days after the month.
 *  - Pension (Private Organization Employees' Pension, Proclamation No. 1268/2022): employee 7% + employer 11%
 *    of the basic salary, paid within 30 days after the month.
 *  - Business profit tax for a company: 30% of the yearly taxable profit. Since 2025 at least 2.5% of turnover
 *    (minimum alternative tax). Fiscal year: 8 July – 7 July (Hamle 1 – Sene 30); declared within 4 months after.
 *  - Withholding tax 3% on a single payment for goods of 20,000 ETB or more, or services of 10,000 ETB or more,
 *    for companies that are withholding agents.
 * ==================================================================== */
const FIN_VAT = 0.15, FIN_PENSION_EMP = 0.07, FIN_PENSION_ER = 0.11, FIN_PROFIT_TAX = 0.30, FIN_MAT = 0.025, FIN_WHT = 0.03;
const FIN_WHT_GOODS = 20000, FIN_WHT_SERVICES = 10000;
const FIN_BRACKETS = [[2000, 0, 0], [4000, 0.15, 300], [7000, 0.20, 500], [10000, 0.25, 850], [14000, 0.30, 1350], [Infinity, 0.35, 2050]];
const BILL_SHEET = "Bills to pay";
const BILL_HEADERS = ["ID", "Added", "To", "What", "Amount", "Due", "Status", "Paid on", "Paid by", "By", "Note"];
// expenses that are services or goods for withholding; utilities, rent, taxes and bank charges are not
const WHT_SERVICES = ["Repairs", "Transport", "Marketing", "Cleaning & supplies", "Other"], WHT_GOODS = ["Equipment", "Gas & fuel"];
// bills that usually come every month: if one is missing this month it is shown
const MONTHLY_BILLS = ["Rent", "Electricity", "Water", "Electricity & water", "Internet & phone"];

function employmentTax_(gross) {
  const g = Number(gross) || 0;
  for (let i = 0; i < FIN_BRACKETS.length; i++) if (g <= FIN_BRACKETS[i][0]) return round2_(Math.max(0, g * FIN_BRACKETS[i][1] - FIN_BRACKETS[i][2]));
  return 0;
}

function finSettings_() {
  let s = {};
  try { s = JSON.parse(PropertiesService.getScriptProperties().getProperty("FIN_SETTINGS") || "{}"); } catch (err) { s = {}; }
  return { investment: Number(s.investment) || 0, investedOn: s.investedOn || "", roomsVat: s.roomsVat !== false, withholding: !!s.withholding,
    inputVat: s.inputVat || {}, dishCost: s.dishCost || {} };
}
// Saves only what is sent: the investment, the VAT paid on purchases of one month, one dish's cost...
function saveFinSettings_(data) {
  const s = finSettings_(), num = v => { const n = Number(String(v == null ? "" : v).replace(/[, ]/g, "")); if (isNaN(n) || n < 0 || n > 1e11) throw new Error("FIN_NUMBER"); return round2_(n); };
  if (data.investment !== undefined) s.investment = num(data.investment);
  if (data.investedOn !== undefined) s.investedOn = /^\d{4}-\d{2}-\d{2}$/.test(String(data.investedOn)) ? String(data.investedOn) : "";
  if (data.roomsVat !== undefined) s.roomsVat = !!data.roomsVat;
  if (data.withholding !== undefined) s.withholding = !!data.withholding;
  if (data.inputVat !== undefined) s.inputVat[monthOf_(data.month)] = num(data.inputVat);
  if (data.dishId !== undefined) {
    const id = String(data.dishId).slice(0, 40);
    if (data.dishCost === "" || data.dishCost == null) delete s.dishCost[id]; else s.dishCost[id] = num(data.dishCost);
  }
  PropertiesService.getScriptProperties().setProperty("FIN_SETTINGS", JSON.stringify(s));
}

/* ---------- bills to pay (suppliers, electricity, water, loans…): written by the finance officer ---------- */
function billRows_() {
  return rowsOf_(BILL_SHEET).filter(r => r.str("ID")).map(r => ({ id: r.str("ID"), to: r.str("To"), what: r.str("What"), amount: Number(r.get("Amount")) || 0,
    due: r.get("Due") ? dayText_(r.get("Due")) : "", status: r.str("Status") || "To pay", paidOn: r.get("Paid on") ? dayText_(r.get("Paid on")) : "",
    paidBy: r.str("Paid by"), by: r.str("By"), note: r.str("Note"), row: r.row }));
}
function saveBill_(data, who) {
  const clip = (v, n) => text_(safe_(String(v == null ? "" : v).trim().slice(0, n)));
  const amount = Number(String(data.amount || "").replace(/[, ]/g, ""));
  if (!String(data.to || "").trim()) throw new Error("BILL_TO");
  if (!(amount > 0) || amount > 1e10) throw new Error("BILL_AMOUNT");
  const due = dayOf_(data.due);
  sheet_(BILL_SHEET, BILL_HEADERS).appendRow(["B" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(), new Date(), clip(data.to, 80), clip(data.what, 120),
    round2_(amount), "'" + due, "To pay", "", "", who.name, clip(data.note, 200)]);
}
// paid: the bill is marked paid and, if asked, written in the expenses of the day it was paid
function payBill_(data, who) {
  const b = billRows_().filter(x => x.id === String(data.id))[0];
  if (!b) throw new Error("No such bill");
  const sh = sheet_(BILL_SHEET, BILL_HEADERS), col = h => BILL_HEADERS.indexOf(h) + 1;
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
  if (data.paid === false) { sh.getRange(b.row, col("Status")).setValue("To pay"); sh.getRange(b.row, col("Paid on")).setValue(""); sh.getRange(b.row, col("Paid by")).setValue(""); return; }
  if (b.status === "Paid") return;
  sh.getRange(b.row, col("Status")).setValue("Paid");
  sh.getRange(b.row, col("Paid on")).setValue("'" + today);
  sh.getRange(b.row, col("Paid by")).setValue(text_(who.name));
  if (data.category) saveExpense_({ day: today, category: data.category, amount: b.amount, note: b.to + (b.what ? " · " + b.what : "") }, who);
}
function deleteBill_(data) {
  const b = billRows_().filter(x => x.id === String(data.id))[0];
  if (!b) throw new Error("No such bill");
  SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BILL_SHEET).deleteRow(b.row);
}

/* ---------- date helpers ---------- */
const finAddMonths_ = (m, n) => { const [y, mo] = m.split("-").map(Number), d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const finLastDay_ = m => { const [y, mo] = m.split("-").map(Number); return m + "-" + String(new Date(y, mo, 0).getDate()).padStart(2, "0"); };
const finAddDays_ = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/* ---------- one month's money, without VAT, with the employer's pension ---------- */
function finMonthData_() {
  const purchases = rowsOf_(PURCHASE_SHEET).map(r => ({ day: dayText_(r.get("Day") || r.get("Time")), id: r.str("Item ID"), item: r.str("Item"), unit: r.str("Unit"),
    qty: Number(r.get("Qty")) || 0, price: Number(r.get("Unit price")) || 0, total: Number(r.get("Total")) || 0, supplier: r.str("Supplier") }));
  const expenses = rowsOf_(EXPENSE_SHEET).filter(r => r.str("ID")).map(r => ({ id: r.str("ID"), day: dayText_(r.get("Day")), category: r.str("Category"),
    amount: Number(r.get("Amount")) || 0, note: r.str("Note"), by: r.str("By") }));
  const allBulk = bulkRows_(), meat = meatRows_();
  const bulk = allBulk.filter(s => s.status === "Paid").map(s => Object.assign({}, s, { day: s.paidDay || s.day }));
  return { purchases: purchases, expenses: expenses, allBulk: allBulk, bulk: bulk, meat: meat };
}
function finMonth_(m, d, set) {
  const x = monthMoney_(m, d.purchases, d.expenses, d.meat, d.bulk);
  // rooms and website food: the price includes VAT (unless the setting says otherwise): take it out of the income
  const inclVat = set.roomsVat ? round2_((x.income.rooms + x.income.food) * FIN_VAT / (1 + FIN_VAT)) : 0;
  const pensionEr = round2_(x.payroll.reduce((n, p) => n + p.pay, 0) * FIN_PENSION_ER);
  const income = round2_(x.income.total - inclVat), costs = round2_(x.expenses.total + pensionEr);
  return { month: m, income: income, costs: costs, profit: round2_(income - costs), raw: x, inclVat: inclVat, pensionEr: pensionEr };
}

/* ---------- the whole finance view for one month ---------- */
function finance_(data) {
  const m = monthOf_(data.month), set = finSettings_(), d = finMonthData_();
  const tz = Session.getScriptTimeZone(), today = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), thisMonth = today.slice(0, 7);
  const inM = day => String(day || "").slice(0, 7) === m;
  // the 12 months up to this one (progress, return on investment, the fiscal year)
  const months = [];
  for (let i = 11; i >= 0; i--) months.push(finMonth_(finAddMonths_(m, -i), d, set));
  const now = months[11], prev = months[10], x = now.raw;

  /* --- sales: dishes and drinks (tables), VAT collected there --- */
  const dishes = {};
  let floorVat = 0;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABLE_SHEET);
  const openBills = [];
  if (sh && sh.getLastRow() > 1) {
    const t = tableTable_();
    t.rows.forEach((r, i) => {
      const o = ticketObj_(t, i), day = String(o.Received).slice(0, 10);
      if (o.Status === "Cancelled") return;
      if (o.Status === "Open" && day < today) {
        const left = round2_((+o["Main total"] || 0) + (+o["Butcher total"] || 0) - (+o["Main paid"] || 0) - (+o["Butcher paid"] || 0));
        if (left > 0.5) openBills.push({ code: o.Code, table: o.Table, waiter: o.Waiter, day: day, left: round2_(left * (1 + FIN_VAT)) });
      }
      if (!inM(day)) return;
      floorVat += (+o["Main VAT"] || 0) + (+o["Butcher VAT"] || 0);
      o.items.forEach(l => {
        const k = l.id || l.en;
        const a = dishes[k] = dishes[k] || { id: l.id || "", name: l.en || l.am, am: l.am || "", kind: "dish", qty: 0, offered: 0, revenue: 0, kg: !!l.kg, meat: l.meat || "" };
        a.qty = round2_(a.qty + (+l.qty || 0));
        if (l.free) a.offered = round2_(a.offered + (+l.qty || 0)); else a.revenue = round2_(a.revenue + (+l.sum || (+l.qty || 0) * (+l.price || 0)));
      });
    });
  }
  /* --- what one serving costs: its recipe at the latest buying price; meat by the kilo from the animals bought --- */
  const stock = listStock_(), stockById = {};
  stock.forEach(s => { stockById[s.id] = s; });
  const since90 = finAddDays_(today, -90), perKg = {}, perAnimal = {};
  ["ox", "goat", "sheep"].forEach(a => {
    const rows = d.meat.filter(r => r.day >= since90 && String(r.animal).toLowerCase().indexOf(a === "sheep" ? "sheep" : a) >= 0);
    const kgRows = rows.filter(r => Number(r.kg) > 0), spent = kgRows.reduce((n, r) => n + r.total, 0), kg = kgRows.reduce((n, r) => n + Number(r.kg), 0);
    perKg[a] = kg > 0 ? round2_(spent / kg) : 0;
    const cnt = rows.reduce((n, r) => n + r.count, 0);
    perAnimal[a] = cnt > 0 ? round2_(rows.reduce((n, r) => n + r.total, 0) / cnt) : 0;
  });
  const menu = readMenu_(false).items, menuById = {};
  menu.forEach(it => { menuById[it.id] = it; });
  const dishList = Object.keys(dishes).map(k => {
    const a = dishes[k], it = menuById[a.id];
    let unitCost = 0, how = "";
    if (it && it.recipe && it.recipe.length && it.recipe.every(r => stockById[r.id] && stockById[r.id].buyPrice !== "")) {
      unitCost = it.recipe.reduce((n, r) => n + r.qty * (Number(stockById[r.id].buyPrice) || 0), 0); how = "recipe";
    } else if (a.kg && perKg[a.meat]) { unitCost = perKg[a.meat]; how = "meat"; }
    if (set.dishCost[a.id] !== undefined) { unitCost = set.dishCost[a.id]; how = "entered"; }
    a.station = it ? it.station : "";
    a.unitCost = round2_(unitCost); a.how = how; a.cost = round2_(unitCost * a.qty);
    a.profit = how ? round2_(a.revenue - a.cost) : null;
    a.margin = how && a.revenue > 0 ? Math.round((a.revenue - a.cost) / a.revenue * 1000) / 10 : null;
    return a;
  });
  // meat supply (bulk) by product
  const bulkProducts = {};
  d.bulk.filter(s => inM(s.day)).forEach(s => s.items.forEach(l => {
    const b = bulkProducts[l.id] = bulkProducts[l.id] || { id: l.id, name: l.en, am: l.am || "", kind: "bulk", qty: 0, offered: 0, revenue: 0, kg: l.unit === "kg" };
    b.qty = round2_(b.qty + (+l.qty || 0)); b.revenue = round2_(b.revenue + (+l.sum || 0));
  }));
  Object.keys(bulkProducts).forEach(k => {
    const b = bulkProducts[k], animal = k === "sheep" ? "sheep" : k === "goat" ? "goat" : k === "ox_whole" ? "ox" : "";
    const unitCost = animal ? perAnimal[animal] : perKg.ox;
    b.unitCost = unitCost; b.how = unitCost ? "meat" : ""; b.cost = round2_(unitCost * b.qty);
    b.profit = unitCost ? round2_(b.revenue - b.cost) : null; b.margin = unitCost && b.revenue > 0 ? Math.round((b.revenue - b.cost) / b.revenue * 1000) / 10 : null;
    dishList.push(b);
  });
  dishList.sort((p, q) => (q.profit == null ? -1e15 : q.profit) - (p.profit == null ? -1e15 : p.profit));

  /* --- VAT --- */
  const bulkVat = round2_(d.bulk.filter(s => inM(s.day)).reduce((n, s) => n + s.vat, 0));
  const roomsFood = round2_(x.income.rooms + x.income.food);
  const otherVat = set.roomsVat ? round2_(roomsFood * FIN_VAT / (1 + FIN_VAT)) : round2_(roomsFood * FIN_VAT);
  const output = round2_(floorVat + bulkVat + otherVat), input = Number(set.inputVat[m]) || 0;
  const boughtTotal = round2_(x.expenses.purchases + x.expenses.meat);
  const vat = { restaurant: round2_(floorVat), bulk: bulkVat, roomsFood: otherVat, output: output, input: input, inputEntered: set.inputVat[m] !== undefined,
    inputMax: round2_(boughtTotal * FIN_VAT / (1 + FIN_VAT)), toPay: round2_(Math.max(0, output - input)), credit: round2_(Math.max(0, input - output)),
    due: finLastDay_(finAddMonths_(m, 1)), roomsVat: set.roomsVat };

  /* --- salaries: income tax and pension --- */
  const sal = listSalaries_(m);
  const people = sal.rows.map(p => {
    const tax = employmentTax_(p.pay), pe = round2_(p.pay * FIN_PENSION_EMP), pr = round2_(p.pay * FIN_PENSION_ER);
    return { name: p.name, role: p.role, title: p.title, salary: p.salary, days: p.days, monthDays: p.monthDays, gross: p.pay, tax: tax, pensionEmp: pe, pensionEr: pr,
      net: round2_(p.pay - tax - pe), paid: p.paid };
  });
  const sum = (a, k) => round2_(a.reduce((n, r) => n + (Number(r[k]) || 0), 0));
  const payDue = finAddDays_(finLastDay_(m), 30);
  const payroll = { people: people, gross: sum(people, "gross"), tax: sum(people, "tax"), pensionEmp: sum(people, "pensionEmp"), pensionEr: sum(people, "pensionEr"),
    net: sum(people, "net"), due: payDue, noSalary: sal.noSalary };
  payroll.pension = round2_(payroll.pensionEmp + payroll.pensionEr);
  payroll.toGov = round2_(payroll.tax + payroll.pension);

  /* --- withholding tax 3% (payments of 20,000 for goods / 10,000 for services or more) --- */
  const wht = [];
  const groups = {};
  d.purchases.filter(p => inM(p.day)).forEach(p => { const k = p.day + "|" + (p.supplier || "?"); groups[k] = groups[k] || { day: p.day, to: p.supplier || "—", what: [], amount: 0, kind: "goods" }; groups[k].what.push(p.item); groups[k].amount = round2_(groups[k].amount + p.total); });
  Object.keys(groups).forEach(k => { const g = groups[k]; if (g.amount >= FIN_WHT_GOODS) wht.push({ day: g.day, to: g.to, what: g.what.slice(0, 4).join(", "), amount: g.amount, kind: "goods", wht: round2_(g.amount * FIN_WHT) }); });
  d.meat.filter(r => inM(r.day) && r.total >= FIN_WHT_GOODS).forEach(r => wht.push({ day: r.day, to: r.supplier || "—", what: r.count + " × " + r.animal, amount: r.total, kind: "goods", wht: round2_(r.total * FIN_WHT) }));
  x.other.forEach(e => {
    const kind = WHT_SERVICES.indexOf(e.category) >= 0 ? "services" : WHT_GOODS.indexOf(e.category) >= 0 ? "goods" : "";
    if (kind && e.amount >= (kind === "goods" ? FIN_WHT_GOODS : FIN_WHT_SERVICES)) wht.push({ day: e.day, to: e.note || "—", what: e.category, amount: e.amount, kind: kind, wht: round2_(e.amount * FIN_WHT) });
  });
  wht.sort((a, b) => a.day.localeCompare(b.day));

  /* --- profit tax: this fiscal year so far (8 July – 7 July; counted here by months from July) --- */
  const [yy, mm] = m.split("-").map(Number), fyStart = (mm >= 7 ? yy : yy - 1) + "-07";
  const fy = months.filter(r => r.month >= fyStart);
  const fyIncome = sum(fy, "income"), fyProfit = sum(fy, "profit");
  const profitTax = { from: fyStart, months: fy.length, turnover: fyIncome, profit: fyProfit, normal: round2_(Math.max(0, fyProfit) * FIN_PROFIT_TAX),
    minimum: round2_(fyIncome * FIN_MAT) };
  profitTax.estimate = Math.max(profitTax.normal, profitTax.minimum);
  profitTax.usesMinimum = profitTax.minimum > profitTax.normal;
  profitTax.setAside = fy.length ? round2_(profitTax.estimate / fy.length) : 0; // per month, to keep aside
  profitTax.yearEnd = (mm >= 7 ? yy + 1 : yy) + "-07-07";
  profitTax.declareBy = (mm >= 7 ? yy + 1 : yy) + "-11-06";

  /* --- the store against the bar and the kitchen, this month --- */
  const items = {};
  const it = id => (items[id] = items[id] || { id: id, received: 0, sent: 0, storeCount: 0, got: 0, sold: 0, broken: 0, shelfCount: 0, lastCount: "" });
  const msh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MOVES_SHEET);
  if (msh && msh.getLastRow() > 1) {
    msh.getRange(2, 1, msh.getLastRow() - 1, MOVES_HEADERS.length).getValues().forEach(r => {
      const day = r[0] instanceof Date ? Utilities.formatDate(r[0], tz, "yyyy-MM-dd") : String(r[0]).slice(0, 10);
      const id = String(r[2]), ch = Number(r[4]) || 0, why = String(r[6]), place = String(r[1]);
      if (!id) return;
      if (why === "Count" && place !== "warehouse" && day <= finLastDay_(m)) it(id).lastCount = day > it(id).lastCount ? day : it(id).lastCount;
      if (!inM(day)) return;
      const a = it(id);
      if (place === "warehouse") {
        if (why === "Delivery") a.received += ch; else if (why.indexOf("To ") === 0) a.sent -= ch; else if (why === "Count") a.storeCount += ch;
      } else {
        if (why === "From store") a.got += ch; else if (why === "Sale" || why === "Cancelled") a.sold -= ch; else if (why === "Broken") a.broken -= ch; else if (why === "Count") a.shelfCount += ch;
        else if (why === "Delivery") a.got += ch;
      }
    });
  }
  const r3 = n => Math.round(n * 1000) / 1000;
  const stockCheck = stock.filter(s => s.active || items[s.id]).map(s => {
    const a = items[s.id] || it(s.id), price = Number(s.buyPrice) || 0;
    const transit = r3(a.sent - a.got);               // left the store but did not arrive on the shelf
    const missing = r3(-Math.min(0, a.shelfCount) - Math.min(0, a.storeCount) + Math.max(0, transit)); // counted less than the system says
    const extra = r3(Math.max(0, a.shelfCount) + Math.max(0, a.storeCount));
    return { id: s.id, name: s.name, unit: s.unit, store: s.store, price: price, received: r3(a.received), sent: r3(a.sent), got: r3(a.got), sold: r3(a.sold),
      broken: r3(a.broken), storeCount: r3(a.storeCount), shelfCount: r3(a.shelfCount), transit: transit, missing: missing, extra: extra,
      missingValue: round2_(missing * price), brokenValue: round2_(a.broken * price), shelf: s.inStock, warehouse: s.warehouse, value: round2_((s.inStock + s.warehouse) * price),
      lastCount: a.lastCount, notCounted: !a.lastCount || a.lastCount < m + "-01" };
  }).sort((a, b) => b.missingValue - a.missingValue || a.name.localeCompare(b.name));
  const stockSum = { missingValue: sum(stockCheck, "missingValue"), brokenValue: sum(stockCheck, "brokenValue"), value: sum(stockCheck, "value"),
    notCounted: stockCheck.filter(s => s.notCounted && (s.sold || s.got)).length };

  /* --- costs that are easy to forget --- */
  const offers = listOffers_(62).offers.filter(o => inM(o.time) && o.status !== "Refused").reduce((n, o) => n + o.value, 0);
  const hidden = [
    { key: "Employer pension (11%)", amount: now.pensionEr, note: "Paid by the company on top of the salaries" },
    { key: "Offers to clients", amount: round2_(offers), note: "Dishes given without pay" },
    { key: "Broken or spilled stock", amount: stockSum.brokenValue, note: "At the buying price" },
    { key: "Missing stock", amount: stockSum.missingValue, note: "Counted less than the system says, or lost between the store and the shelf" },
    { key: "Bills customers have not paid", amount: 0, note: "" },
  ];
  /* --- expenses: every cost of the month --- */
  const cats = {};
  x.other.forEach(e => { cats[e.category] = round2_((cats[e.category] || 0) + e.amount); });
  const lastMonths = d.expenses.filter(e => e.day >= finAddMonths_(m, -3) + "-01" && e.day < m + "-01").map(e => e.category);
  const missingBills = MONTHLY_BILLS.filter(c => lastMonths.indexOf(c) >= 0 && !cats[c] && !(c === "Electricity & water" && (cats.Electricity || cats.Water)));
  const expenses = {
    lines: [["Salaries", x.expenses.salaries], ["Employer pension (11%)", now.pensionEr], ["Goods bought (deliveries)", x.expenses.purchases], ["Meat bought (animals)", x.expenses.meat]]
      .concat(Object.keys(cats).sort((a, b) => cats[b] - cats[a]).map(k => [k, cats[k]])).filter(l => l[1] > 0).map(l => ({ what: l[0], amount: l[1] })),
    rows: x.other, total: now.costs, missingBills: missingBills, categories: EXPENSE_CATS };

  /* --- what customers owe the company --- */
  const receivables = [];
  d.allBulk.filter(s => s.status === "Unpaid").forEach(s => receivables.push({ kind: "Meat supply", who: s.customer, phone: s.phone, ref: s.id, since: s.day, due: s.payBy || "", amount: s.total }));
  openBills.forEach(b => receivables.push({ kind: "Table bill", who: b.table + " · " + b.waiter, phone: "", ref: String(b.code), since: b.day, due: b.day, amount: b.left }));
  try {
    const rt = resTable_();
    rt.rows.forEach((row, i) => {
      const o = resObj_(rt.headers, row, i + 2);
      if (["Checked in", "Checked out"].indexOf(o.Status) < 0) return;
      const left = round2_((Number(o.Price) || 0) - (Number(o.Paid) || 0));
      if (left > 0.5) receivables.push({ kind: "Room", who: o["Full name"], phone: o.Phone, ref: o.Code, since: o["Check in"], due: o["Check out"], amount: left });
    });
  } catch (err) {}
  receivables.forEach(r => { r.late = r.due && r.due < today ? Math.round((new Date(today) - new Date(r.due)) / 864e5) : 0; });
  receivables.sort((a, b) => b.late - a.late || b.amount - a.amount);
  hidden[4].amount = sum(receivables.filter(r => r.late > 30), "amount");
  hidden[4].note = "Late more than 30 days: may never be paid";

  /* --- what the company has to pay --- */
  const payables = [];
  const prevM = finAddMonths_(m, -1);
  // the government: last month's VAT, income tax and pension are due this month
  const pm = finMonth_(prevM, d, set);
  const pVat = (() => { const pv = Number(set.inputVat[prevM]) || 0, px = pm.raw;
    let fv = 0; // restaurant VAT of last month
    if (sh && sh.getLastRow() > 1) { const t = tableTable_(); t.rows.forEach((r, i) => { const o = ticketObj_(t, i); if (o.Status !== "Cancelled" && String(o.Received).slice(0, 7) === prevM) fv += (+o["Main VAT"] || 0) + (+o["Butcher VAT"] || 0); }); }
    const rf = px.income.rooms + px.income.food;
    const out = fv + d.bulk.filter(s => String(s.day).slice(0, 7) === prevM).reduce((n, s) => n + s.vat, 0) + (set.roomsVat ? rf * FIN_VAT / (1 + FIN_VAT) : rf * FIN_VAT);
    return round2_(Math.max(0, out - pv)); })();
  const pPay = listSalaries_(prevM).rows;
  const pTax = round2_(pPay.reduce((n, p) => n + employmentTax_(p.pay), 0)), pPen = round2_(pPay.reduce((n, p) => n + p.pay, 0) * (FIN_PENSION_EMP + FIN_PENSION_ER));
  if (pVat > 0) payables.push({ kind: "Government", to: "Ministry of Revenues", what: "VAT " + prevM, amount: pVat, due: finLastDay_(m), auto: true });
  if (pTax > 0) payables.push({ kind: "Government", to: "Ministry of Revenues", what: "Employment income tax " + prevM, amount: pTax, due: finAddDays_(finLastDay_(prevM), 30), auto: true });
  if (pPen > 0) payables.push({ kind: "Government", to: "Pension fund", what: "Pension 7% + 11% " + prevM, amount: pPen, due: finAddDays_(finLastDay_(prevM), 30), auto: true });
  // salaries not paid yet (this month and last month)
  [prevM, m].forEach(k => listSalaries_(k).rows.filter(p => !p.paid).forEach(p => payables.push({ kind: "Salary", to: p.name, what: "Salary " + k, amount: p.pay, due: finLastDay_(k), auto: true })));
  // bills written by the finance officer
  const bills = billRows_();
  bills.filter(b => b.status !== "Paid").forEach(b => payables.push({ kind: "Bill", id: b.id, to: b.to, what: b.what, amount: b.amount, due: b.due, note: b.note }));
  payables.forEach(p => { p.late = p.due && p.due < today ? Math.round((new Date(today) - new Date(p.due)) / 864e5) : 0; });
  payables.sort((a, b) => String(a.due).localeCompare(String(b.due)));

  /* --- progress and return on investment --- */
  const last12 = months.filter(r => r.income || r.costs);
  const yearProfit = sum(last12, "profit");
  const roi = set.investment > 0 ? {
    investment: set.investment, investedOn: set.investedOn, months: last12.length, profit: yearProfit,
    annualProfit: last12.length ? round2_(yearProfit / last12.length * 12) : 0,
  } : null;
  if (roi) {
    roi.percent = Math.round(roi.annualProfit / roi.investment * 1000) / 10;
    roi.paybackYears = roi.annualProfit > 0 ? Math.round(roi.investment / roi.annualProfit * 10) / 10 : null;
  }
  const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);
  const ratios = {
    margin: pct(now.profit, now.income), foodCost: pct(x.expenses.purchases + x.expenses.meat, now.income),
    labour: pct(x.expenses.salaries + now.pensionEr, now.income), rent: pct(cats.Rent || 0, now.income),
    incomeChange: prev.income ? pct(now.income - prev.income, prev.income) : null, profitChange: prev.profit ? pct(now.profit - prev.profit, Math.abs(prev.profit)) : null,
  };
  const income = { restaurant: x.income.restaurant, rooms: round2_(x.income.rooms - (set.roomsVat ? round2_(x.income.rooms * FIN_VAT / (1 + FIN_VAT)) : 0)),
    food: round2_(x.income.food - (set.roomsVat ? round2_(x.income.food * FIN_VAT / (1 + FIN_VAT)) : 0)), bulk: x.income.bulk, total: now.income };

  return {
    month: m, today: today, current: m === thisMonth, company: companyInfo_(), settings: { investment: set.investment, investedOn: set.investedOn, roomsVat: set.roomsVat, withholding: set.withholding },
    income: income, costs: now.costs, profit: now.profit, prev: { income: prev.income, costs: prev.costs, profit: prev.profit }, ratios: ratios, roi: roi,
    history: months.map(r => ({ month: r.month, income: r.income, costs: r.costs, profit: r.profit })),
    vat: vat, payroll: payroll, withholding: { rows: wht, total: sum(wht, "wht"), agent: set.withholding }, profitTax: profitTax,
    toGovernment: round2_(vat.toPay + payroll.toGov + (set.withholding ? sum(wht, "wht") : 0)),
    dishes: dishList, meatCost: { perKg: perKg, perAnimal: perAnimal },
    stock: { items: stockCheck, sum: stockSum }, hidden: hidden, expenses: expenses,
    receivables: receivables, receivableTotal: sum(receivables, "amount"), payables: payables, payableTotal: sum(payables, "amount"),
    bills: bills.slice(-60).reverse().map(b => ({ id: b.id, to: b.to, what: b.what, amount: b.amount, due: b.due, status: b.status, paidOn: b.paidOn, note: b.note })),
    rules: { vat: FIN_VAT * 100, brackets: FIN_BRACKETS.map(b => ({ upTo: b[0] === Infinity ? null : b[0], rate: b[1] * 100, deduct: b[2] })),
      pensionEmp: FIN_PENSION_EMP * 100, pensionEr: FIN_PENSION_ER * 100, profitTax: FIN_PROFIT_TAX * 100, mat: FIN_MAT * 100, wht: FIN_WHT * 100, whtGoods: FIN_WHT_GOODS, whtServices: FIN_WHT_SERVICES },
  };
}
