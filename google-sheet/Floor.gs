/**
 * Selam Village: restaurant floor — waiters, station screens (kitchen, bar, butcher), the two cashiers, and stock.
 *
 * Add this as another file in the Apps Script editor (+ → Script, name it "Floor"). Setup: google-sheet/SETUP.md.
 *
 * How an order moves:
 *   A waiter takes an order at a table on the admin page (Take orders). Each round the waiter sends is one ticket
 *   (a row in the "Table orders" sheet). Every dish goes to its station, set per dish in Menu & photos:
 *   kitchen, bar (barista) or butcher. Each station sees only its own dishes and marks them Ready; the waiter marks
 *   them Served.
 *   The bill is split in two: the butcher cashier takes the butcher dishes (raw meat, tibs, sold by the kilo),
 *   the main cashier takes everything else. A ticket is Paid when both parts are paid.
 *
 * Stock:
 *   Every stock item belongs to the bar or the kitchen and has two quantities: on the shelf (bar / kitchen) and in the
 *   store (warehouse). The inventory person registers deliveries into the store. The bar and the kitchen send a request
 *   when they need something from the store; the inventory person supplies it (the store goes down) and the bar or
 *   kitchen confirms how much really arrived (their shelf goes up). Differences are written down for the owner.
 *   A menu item can be linked to a stock item (e.g. the menu item "Beer" uses 1 of the stock item "Beer bottle").
 *   Stock is taken off when a ticket is sent (or a website order is accepted) and given back if it is cancelled.
 *   Deliveries and counts are registered on the admin page. Every change is written to the "Stock moves" sheet,
 *   which is also what later "how much do we need" suggestions will be learned from.
 */
const TABLE_SHEET = "Table orders";
const TABLE_HEADERS = ["Received", "Status", "Code", "Table", "Waiter", "Items", "Items data", "Stations",
  "Main total", "Butcher total", "Main paid", "Butcher paid", "Main payment", "Butcher payment", "Main cashier", "Butcher cashier",
  "Notes", "History", "Main VAT", "Butcher VAT", "Pay log", "Placed by"];
// The butcher cashier's own orders (customers who order meat at the counter): paid at once — take away ("Counter")
// or brought to their table — or put on a table to be paid later: the table's waiter answers for it like their own order.
const COUNTER_TABLE = "Counter";
// VAT: menu prices are before VAT; the guest pays the price + 15%. The VAT is written beside what was paid
// (it is collected for the government, so it is not counted as income).
const VAT_RATE = 0.15;
const STOCK_SHEET = "Stock";
const STOCK_HEADERS = ["ID", "Store", "Name", "Unit", "In stock", "Low at", "Buy price", "Active", "Warehouse", "Store low at"];
// "Store" column = the department that uses the item (bar or kitchen); "In stock" = on its shelf; "Warehouse" = in the store
const REQ_SHEET = "Store requests";
const REQ_HEADERS = ["ID", "Created", "Status", "Dept", "Requested by", "Lines", "Note", "Supplied by", "Supplied at", "Received by", "Received at", "Difference", "History"];
const MOVES_SHEET = "Stock moves";
const MOVES_HEADERS = ["Time", "Store", "Item ID", "Item", "Change", "After", "Reason", "Ref", "By"];

const STATIONS = ["kitchen", "bar", "butcher"];
const STORES = ["bar", "kitchen"]; // butcher meat follows in a next phase
const ROLE_DEPT = { barista: "bar", kitchen: "kitchen" }; // the shelf each role looks after
const MEATS = ["", "ox", "goat", "sheep"];
const PAY_METHODS = ["Cash", "telebirr", "Card / bank"];
// Which station each staff role works at, and which half of the bill each cashier takes
const ROLE_STATION = { kitchen: "kitchen", barista: "bar", butcher: "butcher" };
const ROLE_PART = { cashier: "main", meatcashier: "butcher" };
const WAITER_CANCEL_MINUTES = 10;

// Actions of this file (called from admin_ in Code.gs, after the role check)
function floorAction_(data, who) {
  switch (data.action) {
    case "floorMenu": return { menu: floorMenu_(), noPrice: noPriceDishes_(), offerers: offerers_(), waiters: who.role === "meatcashier" || who.role === "admin" ? waiterNames_() : [] };
    case "listOffers": return listOffers_(data.days);
    case "listDishes": return listDishes_();
    case "saveDish": return Object.assign({ id: saveDish_(data, who) }, listDishes_());
    case "listBreaks": return listBreaks_(data.days, who);
    case "reportBreak": reportBreak_(data, who); return listBreaks_(data.days, who);
    case "saveAssign": saveAssign_(data); return { layout: tableLayout_() };
    case "checkOffer": checkOffer_(data, who); return listOffers_(data.days);
    case "listTable": return listTable_();
    case "placeTable": return { ticket: placeTable_(data, who) };
    case "setStation": return { ticket: setStation_(data, who) };
    case "cancelTable": return { ticket: cancelTable_(data, who) };
    case "payTable": return { tickets: payTable_(data, who) };
    case "moveTicket": return { ticket: moveTicket_(data, who) };
    case "joinTables": joinTables_(data, who); return listTable_();
    case "splitTable": splitTable_(data, who); return listTable_();
    case "listStock": return { stock: listStock_(), moves: ["admin", "owner", "manager", "inventory"].indexOf(who.role) >= 0 ? stockMoves_(300) : [] };
    case "listStore": return listStore_(who);
    case "requestStock": requestStock_(data, who); return listStore_(who);
    case "supplyRequest": supplyRequest_(data, who); return listStore_(who);
    case "receiveRequest": receiveRequest_(data, who); return listStore_(who);
    case "cancelRequest": cancelRequest_(data, who); return listStore_(who);
    case "refillForecast": return refillForecast_(); // Forecast.gs: when to order next
    case "countAlerts": return countAlerts_(data.days, who);
    case "insights": return { insights: insights_(data.days, who) };
    case "report": return { report: report_(data.days, who) };
    case "profit": return { profit: profit_(data.month) };
    case "listExpenses": return { expenses: listExpenses_(data.month) };
    case "saveExpense": saveExpense_(data, who); return { expenses: listExpenses_(data.month) };
    case "deleteExpense": deleteExpense_(data); return { expenses: listExpenses_(data.month) };
    case "listSalaries": return { salaries: listSalaries_(data.month) };
    case "markSalary": markSalary_(data, who); return { salaries: listSalaries_(data.month) };
    case "listMeatBuys": return { meat: listMeatBuys_(data.month) };
    case "saveMeatBuy": saveMeatBuy_(data, who); return { meat: listMeatBuys_(data.month) };
    case "deleteMeatBuy": deleteMeatBuy_(data); return { meat: listMeatBuys_(data.month) };
    case "listBulk": return { bulk: listBulk_(who) };
    case "saveBulk": return { sale: saveBulk_(data, who), bulk: listBulk_(who) };
    case "cancelBulk": cancelBulk_(data, who); return { bulk: listBulk_(who) };
    case "payBulk": return { sale: payBulk_(data, who), bulk: listBulk_(who) };
    case "listPOs": return { po: listPOs_(who) };
    case "savePO": return { order: savePO_(data, who), po: listPOs_(who) };
    case "setPOStatus": setPOStatus_(data, who); return { po: listPOs_(who) };
    case "receivePO": return { order: receivePO_(data, who), po: listPOs_(who), store: listStore_(who) };
    case "listDispatch": return { dispatch: Object.assign(listDispatch_(), { company: companyInfo_() }) };
    case "companyInfo": return { company: companyInfo_() };
    case "finance": return { finance: finance_(data) };
    case "saveFinSettings": saveFinSettings_(data); return { finance: finance_(data) };
    case "saveBill": saveBill_(data, who); return { finance: finance_(data) };
    case "payBill": payBill_(data, who); return { finance: finance_(data) };
    case "deleteBill": deleteBill_(data); return { finance: finance_(data) };
    case "managerFeatures": if (who.role !== "admin") throw new Error("NOT_ALLOWED"); return { features: managerFeatures_() };
    case "saveManagerFeatures": if (who.role !== "admin") throw new Error("NOT_ALLOWED"); saveManagerFeatures_(data); return { features: managerFeatures_() };
    case "roleScreens": if (who.role !== "admin") throw new Error("NOT_ALLOWED"); return { off: roleOff_() };
    case "saveRoleScreens": if (who.role !== "admin") throw new Error("NOT_ALLOWED"); saveRoleScreens_(data); return { off: roleOff_() };
    case "saveCompany": return { company: saveCompany_(data, who) };
    case "editBulk": editBulk_(data, who); return { bulk: listBulk_(who) };
    case "buyPlan": return { plan: buyPlan_() };
    case "saveOxYield": PropertiesService.getScriptProperties().setProperty("OX_YIELD", String(Math.max(20, Math.min(1000, Math.round(Number(data.kg) || 0)) || 150))); return { plan: buyPlan_() };
    case "dispatchBulk": dispatchBulk_(data, who); return { dispatch: listDispatch_(), bulk: who.role === "butcher" ? null : listBulk_(who) };
    case "saveMeatCustomer": return { customer: saveMeatCustomer_(data, who), bulk: listBulk_(who) };
    case "deleteMeatCustomer": deleteMeatCustomer_(data); return { bulk: listBulk_(who) };
    case "listLeave": return listLeave_();
    case "saveLeave": saveLeave_(data, who); return listLeave_();
    case "deleteLeave": deleteLeave_(data); return listLeave_();
    case "getLayout": return { layout: tableLayout_(), waiters: publicStaff_().filter(x => x.active && x.role === "waiter").map(x => x.name) };
    case "saveLayout": saveLayout_(data); return { layout: tableLayout_() };
    case "tablePayStart": return { pay: tablePayStart_(data, who) };
    case "tablePayStatus": return { pay: tablePayStatus_(data.ref) };
    case "kpis": return { kpis: kpis_(data.days) };
    case "saveStockItem": saveStockItem_(data, who); return { stock: listStock_() };
    case "stockIn": stockIn_(data, who); return { stock: listStock_() };
    case "stockCount": stockCount_(data, who); return { stock: listStock_() };
    default: return null;
  }
}

/* ---------- What waiters can order ---------- */
// Every dish with a price can be ordered at the table, also the ones hidden on the website. Sold-out dishes are left out.
function floorMenu_() {
  const menu = readMenu_(false);
  const sold = soldOutList_();
  const left = {};
  listStock_().forEach(s => { left[s.id] = s; });
  return menu.items.filter(it => it.price !== "" && sold.indexOf(it.id) < 0).map(it => {
    // how many servings are left (whole servings): the raw material that runs out first decides
    const lines = (it.recipe || []).filter(r => left[r.id]);
    const n = lines.length ? Math.min.apply(null, lines.map(r => Math.floor(Math.max(0, left[r.id].inStock) / r.qty))) : null;
    return {
      id: it.id, cat: it.cat, en: it.nameEn, am: it.nameAm, price: it.price, station: it.station, cook: it.cook, byKg: it.byKg, meat: it.meat,
      left: lines.length === 1 || it.cat === "bar" ? n : null, // kitchen dishes: shown when the stock is low (lowOn) instead
      lowOn: lines.filter(r => left[r.id].lowAt !== "" && left[r.id].inStock <= left[r.id].lowAt).map(r => left[r.id].name),
    };
  });
}

// Dishes on the menu without a price: waiters can't order them until the admin (or the general manager) writes one
function noPriceDishes_() {
  return readMenu_(false).items.filter(it => it.price === "").map(it => it.nameEn || it.nameAm);
}

/* ---------- Table orders sheet ---------- */
function tableTable_() {
  const sheet = sheet_(TABLE_SHEET, TABLE_HEADERS);
  ensureCols_(sheet, TABLE_HEADERS);
  const t = readTable_(TABLE_SHEET);
  return { sheet: sheet, headers: t.headers, rows: t.rows };
}

// Only the last rows: the floor screens need today's tickets, not the whole history
function recentTickets_(n) {
  const sheet = sheet_(TABLE_SHEET, TABLE_HEADERS);
  ensureCols_(sheet, TABLE_HEADERS);
  const last = sheet.getLastRow(), cols = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, cols).getValues()[0].map(String);
  if (last < 2) return { sheet: sheet, headers: headers, rows: [], first: 2 };
  const first = Math.max(2, last - n + 1);
  return { sheet: sheet, headers: headers, rows: sheet.getRange(first, 1, last - first + 1, cols).getValues(), first: first };
}

function ticketObj_(t, i) {
  const o = resObj_(t.headers, t.rows[i], (t.first || 2) + i);
  delete o.hasDoc;
  try { o.items = JSON.parse(o["Items data"] || "[]"); } catch (err) { o.items = []; }
  try { o.stations = JSON.parse(o.Stations || "{}"); } catch (err) { o.stations = {}; }
  try { o.payLog = JSON.parse(o["Pay log"] || "[]"); } catch (err) { o.payLog = []; }
  delete o["Items data"]; delete o.Stations; delete o["Pay log"];
  const r = t.rows[i][t.headers.indexOf("Received")];
  o.ageMin = r instanceof Date ? Math.round((Date.now() - r.getTime()) / 60000) : 0;
  return o;
}

function findTicket_(t, code) {
  const iC = t.headers.indexOf("Code");
  for (let i = t.rows.length - 1; i >= 0; i--) if (String(t.rows[i][iC]) === String(code)) return i;
  throw new Error("No order with the code " + code);
}

// Open tickets plus everything from the last 24 hours
function listTable_() {
  const t = recentTickets_(600);
  const since = Date.now() - 24 * 3600 * 1000;
  const iS = t.headers.indexOf("Status"), iR = t.headers.indexOf("Received");
  const tickets = [];
  for (let i = t.rows.length - 1; i >= 0; i--) {
    const r = t.rows[i][iR];
    const recent = (r instanceof Date ? r.getTime() : Date.parse(r)) > since;
    if (String(t.rows[i][iS]) === "Open" || recent) tickets.push(ticketObj_(t, i));
  }
  return { tickets: tickets, low: listStock_().filter(s => s.active && s.lowAt !== "" && s.inStock <= s.lowAt),
    layout: tableLayout_(), pays: recentTablePays_(), telebirr: telebirrConfig_().live, offers: offerStatus_(tickets), vat: VAT_RATE * 100, joins: joinMap_(), company: companyInfo_() };
}

/* ---------- A waiter sends an order ---------- */
const round2_ = n => Math.round(n * 100) / 100;
const kgText_ = kg => (Math.round(kg * 10) / 10) + " kg";

// An order moves to another table (or gets its table: a counter order put on the bill before the table was known).
// The waiter of the order, the butcher cashier for the orders taken at the counter, or the admin.
function moveTicket_(data, who) {
  const table = safe_(String(data.table || "").trim().slice(0, 20));
  if (tableLabels_(tableLayout_().rooms).indexOf(table) < 0) throw new Error("UNKNOWN_TABLE:" + table);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = recentTickets_(3000);
    const i = findTicket_(t, data.code);
    const o = ticketObj_(t, i);
    if (o.Status !== "Open") throw new Error("MOVE_CLOSED");
    const mine = o.Waiter === who.name || (who.role === "meatcashier" && o["Placed by"]);
    if (who.role !== "admin" && !mine) throw new Error("NOT_ALLOWED");
    const host = hostOf_(table);
    if (host === o.Table) return o;
    setCells_(t, i, { Table: host });
    appendHistory_(t, i, stamp_(who.name, "Moved from " + (o.Table === COUNTER_TABLE ? "no table" : o.Table) + " to " + host));
    return ticketObj_(t, i);
  } finally {
    lock.releaseLock();
  }
}
// The waiters who can answer for a table (active accounts)
function waiterNames_() {
  return publicStaff_().filter(s => s.active && s.role === "waiter").map(s => s.name).sort();
}
function placeTable_(data, who) {
  const clip = (v, n) => safe_(String(v == null ? "" : v).trim().slice(0, n));
  const counter = who.role === "meatcashier"; // an order taken at the butcher counter
  const payNow = counter && !!data.payNow;
  let table = clip(data.table, 20);
  if (!table && counter) table = COUNTER_TABLE; // take away, or no table yet: the waiter adds it later
  if (!table) throw new Error("TABLE_REQUIRED");
  if (table !== COUNTER_TABLE && tableLabels_(tableLayout_().rooms).indexOf(table) < 0) throw new Error("UNKNOWN_TABLE:" + table);
  const host = table === COUNTER_TABLE ? table : hostOf_(table); // a table joined to another: the order goes on the other table's bill
  const menu = readMenu_(false);
  const sold = soldOutList_();
  const lines = [];
  (Array.isArray(data.items) ? data.items : []).slice(0, 60).forEach(x => {
    const it = menu.items.filter(m => m.id === String(x.id))[0];
    if (!it) return;
    if (it.price === "" || sold.indexOf(it.id) >= 0) throw new Error("UNAVAILABLE:" + (it.nameEn || it.nameAm));
    let qty = Number(x.qty) || 0;
    // dishes sold by the kilo: 0.5 kg steps; everything else: whole servings
    qty = it.byKg ? Math.round(qty * 2) / 2 : Math.round(qty);
    if (qty <= 0) return;
    if (qty > (it.byKg ? 30 : 99)) throw new Error("TOO_MUCH:" + (it.nameEn || it.nameAm));
    const line = { id: it.id, en: it.nameEn, am: it.nameAm, qty: qty, kg: it.byKg, price: it.price, sum: round2_(qty * it.price),
      st: it.station, meat: it.meat || "", note: clip(x.note, 80) };
    if (it.station === "butcher" && it.cook) line.cook = true; // cut at the butcher, cooked in the kitchen
    // Offered by the owner (on the house): costs nothing on the bill; its value is kept for the owner's list of offers
    if (x.free) {
      const by = clip(x.free.by, 60), to = clip(x.free.to, 60);
      if (!by) throw new Error("OFFER_BY");
      if (!to) throw new Error("OFFER_TO");
      line.free = { by: by, to: to };
      line.offerId = "F" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase();
      line.value = line.sum;
      line.sum = 0;
    }
    lines.push(line);
  });
  if (!lines.length) throw new Error("EMPTY");
  if (counter && lines.some(l => l.st !== "butcher" || l.free)) throw new Error("COUNTER_BUTCHER_ONLY");
  const stations = {};
  lines.forEach(l => { stations[l.st] = "New"; if (l.cook) stations.kitchen = "New"; });
  const butcher = round2_(lines.filter(l => l.st === "butcher").reduce((n, l) => n + l.sum, 0));
  const main = round2_(lines.filter(l => l.st !== "butcher").reduce((n, l) => n + l.sum, 0));

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = recentTickets_(3000);
    const code = newTicketCode_(t);
    const offered = lines.filter(l => l.free);
    // who answers for the order: the waiter. A counter order paid later gets its waiter right away (the cashier
    // chooses; the screen suggests the waiter already serving the table); the table can be added or changed later.
    let waiter = who.name;
    if (counter) {
      const iS = t.headers.indexOf("Status"), iT = t.headers.indexOf("Table"), iW = t.headers.indexOf("Waiter");
      const onTable = table === COUNTER_TABLE ? null : t.rows.filter(r => String(r[iS]) === "Open" && String(r[iT]) === host && String(r[iW]))[0];
      if (waiterNames_().indexOf(String(data.waiter || "")) >= 0) waiter = String(data.waiter);
      else if (onTable) waiter = String(onTable[iW]);
      else if (!payNow) throw new Error("COUNTER_WAITER");
    }
    const allFree = main === 0 && butcher === 0; // only offers: nothing to pay
    const values = {
      Received: new Date(), Status: allFree ? "Paid" : "Open", Code: code, Table: host, Waiter: waiter, "Placed by": counter ? who.name : "",
      Items: lines.map(lineText_).join("\n"), "Items data": JSON.stringify(lines), Stations: JSON.stringify(stations),
      "Main total": main, "Butcher total": butcher, "Main paid": "", "Butcher paid": "",
      Notes: clip(data.notes, 300), History: stamp_(who.name, counter ? "Order taken at the butcher counter" + (payNow ? "" : ", on the table for " + waiter) : "Order sent") +
        (offered.length ? "\n" + stamp_(who.name, "Offer: " + offered.map(l => lineText_(l) + " by " + l.free.by + " to " + l.free.to).join("; ")) : ""),
    };
    if (allFree) { values["Main payment"] = "Offer"; values["Butcher payment"] = "Offer"; }
    t.sheet.appendRow(resRow_(t, values));
    if (offered.length) saveOffers_(code, table, who.name, offered);
    moveStock_(stockNeeded_(lines, menu), -1, "Sale", code, who.name);
    const t2 = recentTickets_(5);
    if (payNow) { // paid at the counter right away
      const method = PAY_METHODS.indexOf(data.method) >= 0 ? data.method : "Cash";
      const j = findTicket_(t2, code), amount = payPart_(t2, j, ticketObj_(t2, j), "Butcher", null, method, who.name);
      appendHistory_(t2, j, stamp_(who.name, "Butcher part paid: " + amount + " ETB, " + method));
    }
    return ticketObj_(t2, findTicket_(t2, code));
  } finally {
    lock.releaseLock();
  }
}

function lineText_(l) {
  return (l.kg ? kgText_(l.qty) + " " : l.qty + " × ") + (l.en || l.am) + (l.am && l.en ? " (" + l.am + ")" : "") + (l.note ? " [" + l.note + "]" : "") +
    (l.free ? " (offer)" : "");
}

function newTicketCode_(t) {
  const A = "ACDEFGHJKMNPQRTUVWXY34679";
  const iC = t.headers.indexOf("Code");
  const used = {};
  t.rows.forEach(r => { used[r[iC]] = 1; });
  let c;
  do { c = "T-"; for (let i = 0; i < 5; i++) c += A.charAt(Math.floor(Math.random() * A.length)); } while (used[c]);
  return c;
}

/* ---------- Stations: Ready / Served ---------- */
function setStation_(data, who) {
  const station = String(data.station || ""), status = String(data.status || "");
  if (STATIONS.indexOf(station) < 0 || ["New", "Ready", "Served"].indexOf(status) < 0) throw new Error("Unknown status");
  // a station marks its own dishes; the waiter only marks them served
  if (who.role !== "admin") {
    const mine = ROLE_STATION[who.role] === station;
    if (!(mine || (who.role === "waiter" && status === "Served"))) throw new Error("NOT_ALLOWED");
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = recentTickets_(600);
    const i = findTicket_(t, data.code);
    const o = ticketObj_(t, i);
    if (o.Status === "Cancelled") throw new Error("CANCELLED");
    if (!o.stations[station]) throw new Error("No such station on this order");
    o.stations[station] = status;
    setCells_(t, i, { Stations: JSON.stringify(o.stations) });
    appendHistory_(t, i, stamp_(who.name, station + ": " + status));
    return ticketObj_(t, i);
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Cancel a ticket ----------
 * The admin can cancel any unpaid ticket. A waiter can cancel their own ticket within 10 minutes,
 * while no station has marked anything ready. The stock taken for it is given back. */
function cancelTable_(data, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = recentTickets_(3000);
    const i = findTicket_(t, data.code);
    const o = ticketObj_(t, i);
    if (o.Status === "Cancelled") return o;
    if (+o["Main paid"] > 0 || +o["Butcher paid"] > 0 || o["Main payment"] === "Offer") throw new Error("ALREADY_PAID");
    if (who.role !== "admin") {
      const untouched = Object.keys(o.stations).every(k => o.stations[k] === "New");
      if (o.Waiter !== who.name || !untouched || o.ageMin > WAITER_CANCEL_MINUTES) throw new Error("WAITER_CANCEL");
    }
    setCells_(t, i, { Status: "Cancelled" });
    const reason = String(data.reason || "").trim().slice(0, 200);
    appendHistory_(t, i, stamp_(who.name, "Cancelled" + (reason ? ": " + reason : "")));
    moveStock_(stockNeeded_(o.items, readMenu_(false)), +1, "Cancelled", o.Code, who.name);
    cancelOffers_(o.Code);
    return ticketObj_(t, i);
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Cashiers ----------
 * The main cashier takes the kitchen and bar dishes, the butcher cashier takes the butcher dishes.
 * One payment covers all the given tickets (usually all open tickets of one table). */
function payTable_(data, who) {
  const part = who.role === "admin" ? (data.part === "butcher" ? "butcher" : "main") : ROLE_PART[who.role];
  if (!part) throw new Error("NOT_ALLOWED");
  const method = PAY_METHODS.indexOf(data.method) >= 0 ? data.method : "Cash";
  const P = part === "butcher" ? "Butcher" : "Main";
  const codes = (Array.isArray(data.codes) ? data.codes : []).slice(0, 50).map(String);
  if (!codes.length) throw new Error("EMPTY");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = recentTickets_(3000);
    const done = [];
    // Split bill: picks = [{ code, i (line of the round), qty }] — only those are paid now; the rest stays on the table
    const split = Array.isArray(data.picks), byCode = {};
    if (split) data.picks.slice(0, 300).forEach(p => { (byCode[String(p.code)] = byCode[String(p.code)] || {})[Number(p.i)] = Number(p.qty) || 0; });
    let paidNow = 0;
    codes.forEach(code => {
      const i = findTicket_(t, code);
      const o = ticketObj_(t, i);
      if (o.Status === "Cancelled") throw new Error("CANCELLED");
      if (split && !byCode[code]) { done.push(o); return; }
      const amount = payPart_(t, i, o, P, split ? byCode[code] : null, method, who.name);
      if (amount > 0) appendHistory_(t, i, stamp_(who.name, (part === "butcher" ? "Butcher part" : "Main part") + (split ? " (split bill)" : "") + " paid: " + amount + " ETB, " + method));
      paidNow += amount;
      done.push(ticketObj_(t, i));
    });
    if (split && !(paidNow > 0)) throw new Error("SPLIT_EMPTY");
    releaseJoins_(t, done.map(o => o.Table));
    return done;
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Paying a part (kitchen & bar "Main", or "Butcher") of one round, all of it or some of its lines ----------
 * Each line keeps how much of it is paid (l.paid). "Main paid" / "Butcher paid" add up what was paid, and the
 * "Pay log" keeps every payment (amount, VAT, method, who, when): a split bill can be paid by several people. */
const partOfLine_ = l => (l.st === "butcher" ? "Butcher" : "Main");
const partLeft_ = (o, P) => round2_((Number(o[P + " total"]) || 0) - (Number(o[P + " paid"]) || 0));
// picks: { lineIndex: qty } or null (everything left). Returns the amount paid now (before VAT).
function payPart_(t, i, o, P, picks, method, by) {
  const total = Number(o[P + " total"]) || 0, before = Number(o[P + " paid"]) || 0;
  if (!(total - before > 0.004)) return 0;
  let amount = 0;
  o.items.forEach((l, j) => {
    if (partOfLine_(l) !== P) return;
    const left = round2_(l.qty - (Number(l.paid) || 0));
    if (!(left > 0)) return;
    const q = picks ? Math.min(left, Math.max(0, Number(picks[j]) || 0)) : left;
    if (!(q > 0)) return;
    l.paid = round2_((Number(l.paid) || 0) + q);
    amount += l.free ? 0 : q * l.price;
  });
  const finished = o.items.every(l => partOfLine_(l) !== P || (Number(l.paid) || 0) >= l.qty - 1e-9);
  amount = finished ? round2_(total - before) : round2_(Math.min(amount, total - before)); // the last payment closes the part exactly
  if (!(amount > 0) && !finished) return 0;
  const vat = round2_(amount * VAT_RATE), prev = String(o[P + " payment"] || "");
  const log = (o.payLog || []).concat([{ p: P, amt: amount, vat: vat, m: method, by: by,
    at: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm") }]);
  const values = { "Items data": JSON.stringify(o.items), "Pay log": JSON.stringify(log) };
  values[P + " paid"] = round2_(before + amount);
  values[P + " VAT"] = round2_((Number(o[P + " VAT"]) || 0) + vat);
  values[P + " payment"] = prev && prev !== method ? "Mixed" : method;
  values[P + " cashier"] = by;
  const other = P === "Main" ? "Butcher" : "Main";
  if (finished && !(partLeft_(o, other) > 0.004)) values.Status = "Paid";
  setCells_(t, i, values);
  // keep this object up to date (the other part may be paid next, with the same object)
  o.payLog = log; o[P + " paid"] = values[P + " paid"]; o[P + " VAT"] = values[P + " VAT"]; o[P + " payment"] = values[P + " payment"];
  if (values.Status) o.Status = values.Status;
  return amount;
}
// What is still to pay on a table (VAT included), or on the chosen lines only
function picksDue_(tickets, picks) {
  let due = 0;
  (picks || []).forEach(p => {
    const o = tickets.filter(t => t.Code === String(p.code))[0], l = o && o.items[Number(p.i)];
    if (!o || o.Status !== "Open" || !l || l.free) return;
    due += Math.min(Math.max(0, Number(p.qty) || 0), round2_(l.qty - (Number(l.paid) || 0))) * l.price;
  });
  return round2_(round2_(due) * (1 + VAT_RATE));
}

/* ======================================================================
 * Stock (bar now; kitchen and butcher follow)
 * ==================================================================== */
function stockTable_() {
  const sheet = sheet_(STOCK_SHEET, STOCK_HEADERS);
  ensureCols_(sheet, STOCK_HEADERS);
  const t = readTable_(STOCK_SHEET);
  return { sheet: sheet, headers: t.headers, rows: t.rows };
}

function stockObj_(h, r) {
  const n = v => (v === "" || v == null ? "" : Number(v) || 0);
  return {
    id: String(r[h.indexOf("ID")]), store: String(r[h.indexOf("Store")] || "bar"), name: String(r[h.indexOf("Name")]).replace(/^'/, ""),
    unit: String(r[h.indexOf("Unit")] || "").replace(/^'/, ""), inStock: Number(r[h.indexOf("In stock")]) || 0,
    lowAt: n(r[h.indexOf("Low at")]), buyPrice: n(r[h.indexOf("Buy price")]),
    warehouse: h.indexOf("Warehouse") >= 0 ? Number(r[h.indexOf("Warehouse")]) || 0 : 0,
    storeLowAt: h.indexOf("Store low at") >= 0 ? n(r[h.indexOf("Store low at")]) : "",
    active: !(r[h.indexOf("Active")] === false || /^(false|no|0)$/i.test(String(r[h.indexOf("Active")]))),
  };
}

function listStock_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(STOCK_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  const t = stockTable_();
  return t.rows.map(r => stockObj_(t.headers, r)).filter(s => s.id);
}

// Owner: add a stock item or change its name, unit, warning level, buying price or active state.
// The quantity itself only changes through deliveries, counts and sales.
function saveStockItem_(data, who) {
  const name = safe_(String(data.name || "").trim().slice(0, 80));
  if (!name) throw new Error("Please enter a name.");
  const store = STORES.indexOf(data.store) >= 0 ? data.store : "bar";
  const num = v => (v === "" || v == null || isNaN(Number(v)) ? "" : Math.max(0, Number(v)));
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = stockTable_();
    const iId = t.headers.indexOf("ID");
    let i = data.id ? t.rows.findIndex(r => String(r[iId]) === String(data.id)) : -1;
    const values = { Store: store, Name: name, Unit: safe_(String(data.unit || "").trim().slice(0, 20)), "Low at": num(data.lowAt),
      "Store low at": num(data.storeLowAt), "Buy price": num(data.buyPrice), Active: data.active !== false };
    if (who && who.role !== "admin") delete values["Buy price"]; // prices: admin only
    if (i < 0) {
      if (data.id) throw new Error("No such stock item");
      if (t.rows.some(r => String(r[t.headers.indexOf("Name")]).toLowerCase() === name.toLowerCase() && r[iId])) throw new Error("There is already a stock item with this name.");
      values.ID = "s" + Utilities.getUuid().replace(/-/g, "").slice(0, 8);
      values["In stock"] = 0;
      values.Warehouse = 0;
      t.sheet.appendRow(t.headers.map(h => (values[h] === undefined ? "" : values[h])));
    } else {
      Object.keys(values).forEach(h => {
        const c = t.headers.indexOf(h);
        if (c >= 0) t.sheet.getRange(i + 2, c + 1).setValue(values[h]);
      });
    }
  } finally {
    lock.releaseLock();
  }
}

// A delivery arrived: add it. lines = [{ id, qty }]
// A delivery: every line has how many arrived and the price paid per unit. The price goes to the "Purchases" sheet
// (what was spent, for the owner's month) and becomes the item's buying price.
const PURCHASE_SHEET = "Purchases";
const PURCHASE_HEADERS = ["Time", "Day", "Item ID", "Item", "Unit", "Qty", "Unit price", "Total", "Supplier", "By"];
function stockIn_(data, who) {
  const changes = (Array.isArray(data.lines) ? data.lines : []).slice(0, 100)
    .map(l => ({ id: String(l.id), qty: Math.round((Number(l.qty) || 0) * 1000) / 1000, price: Number(String(l.price == null ? "" : l.price).replace(",", ".")) }))
    .filter(l => l.qty > 0);
  if (!changes.length) throw new Error("EMPTY");
  if (changes.some(l => isNaN(l.price) || !(l.price > 0))) throw new Error("PRICE_NEEDED");
  const ref = safe_(String(data.ref || "").trim().slice(0, 60));
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    moveStock_(changes.map(l => ({ id: l.id, qty: l.qty })), +1, "Delivery", ref, who.name, true, data.place === "shelf" && who.role === "admin" ? "shelf" : "warehouse");
    const t = stockTable_(), iId = t.headers.indexOf("ID"), cPrice = t.headers.indexOf("Buy price");
    const tz = Session.getScriptTimeZone(), now = new Date(), day = Utilities.formatDate(now, tz, "yyyy-MM-dd");
    const sh = sheet_(PURCHASE_SHEET, PURCHASE_HEADERS);
    changes.forEach(l => {
      const i = t.rows.findIndex(r => String(r[iId]) === l.id);
      const s = i >= 0 ? stockObj_(t.headers, t.rows[i]) : null;
      if (i >= 0 && cPrice >= 0) t.sheet.getRange(i + 2, cPrice + 1).setValue(round2_(l.price)); // the latest price paid
      sh.appendRow([now, "'" + day, l.id, text_(s ? s.name : l.id), text_(s ? s.unit : ""), l.qty, round2_(l.price), round2_(l.qty * l.price), ref, who.name]);
    });
  } finally {
    lock.releaseLock();
  }
}

// Counted on the shelf: the count becomes the stock, and the difference is written down (shown to the owner)
function stockCount_(data, who) {
  let found = null;
  const counted = Number(data.counted);
  if (data.counted === "" || isNaN(counted) || counted < 0) throw new Error("Please enter the number counted.");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const s = listStock_().filter(x => x.id === String(data.id))[0];
    if (!s) throw new Error("No such stock item");
    // the store is counted by the inventory person; a shelf by its own department
    const place = data.place === "warehouse" ? "warehouse" : "shelf";
    if (place === "warehouse" && ["admin", "inventory"].indexOf(who.role) < 0) throw new Error("NOT_ALLOWED");
    if (place === "shelf" && ROLE_DEPT[who.role] && ROLE_DEPT[who.role] !== s.store) throw new Error("NOT_ALLOWED");
    if (place === "shelf" && who.role === "inventory") throw new Error("NOT_ALLOWED");
    const system = place === "warehouse" ? s.warehouse : s.inStock;
    const diff = Math.round((counted - system) * 1000) / 1000;
    moveStock_([{ id: s.id, qty: diff }], +1, "Count", "", who.name, true, place);
    // a count that does not match the system: written down, and the admin, the general manager and finance are told
    if (diff) {
      found = { ID: "C" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(), Time: new Date(), By: who.name, Role: who.role,
        Place: place === "warehouse" ? "store" : s.store, "Item ID": s.id, Item: text_(s.name), Unit: text_(s.unit), System: system, Counted: counted,
        Difference: diff, Value: s.buyPrice === "" ? "" : round2_(diff * s.buyPrice) };
      found.Kind = "Count";
      countRow_(found);
    }
  } finally {
    lock.releaseLock();
  }
  if (found) countMail_(found);
}

/* ---------- Count differences: when a count is below or above what the system expected ---------- */
const COUNT_SHEET = "Count differences";
const COUNT_HEADERS = ["ID", "Time", "By", "Role", "Place", "Item ID", "Item", "Unit", "System", "Counted", "Difference", "Value", "Kind"];
const COUNT_SEES = ["admin", "owner", "manager", "finance"];

function countRow_(v) {
  const sh = sheet_(COUNT_SHEET, COUNT_HEADERS);
  ensureCols_(sh, COUNT_HEADERS);
  sh.appendRow(COUNT_HEADERS.map(h => (v[h] === undefined ? "" : v[h])));
}
// an email to the admin (NOTIFY_EMAIL), the general manager and finance (the general manager without the money)
function countMail_(c) {
  try {
    const where = c.Place === "store" ? "the store" : "the " + c.Place;
    const what = (c.Difference < 0 ? "MISSING " : "EXTRA ") + Math.abs(c.Difference) + (c.Unit ? " " + c.Unit : "") + " of " + c.Item;
    const line = c.Kind === "Delivery" ? c.By + " (" + c.Place + ") confirmed that " + c.Counted + (c.Unit ? " " + c.Unit : "") + " of " + c.Item + " arrived from the store; the store sent " + c.System + "."
      : c.By + " counted " + c.Counted + (c.Unit ? " " + c.Unit : "") + " of " + c.Item + " in " + where + "; the system expected " + c.System + ".";
    const money = c.Value === "" ? "" : "\nValue at the buying price: " + (c.Value > 0 ? "+" : "") + c.Value + " ETB";
    const subject = (c.Kind === "Delivery" ? "Delivery from the store: " : "Stock count: ") + what;
    const tail = "\n\nOpen " + adminUrl_() + " → Count differences.";
    const to = [NOTIFY_EMAIL || Session.getEffectiveUser().getEmail()];
    const managers = [];
    staffList_().forEach(x => {
      if (!x.email || x.active === false || x.archived || x.pending) return;
      const roles = rolesOf_(x);
      if (roles.indexOf("finance") >= 0 || roles.indexOf("owner") >= 0) to.push(x.email);
      else if (roles.indexOf("manager") >= 0) managers.push(x.email);
    });
    const uniq = a => a.filter((e, i) => e && a.indexOf(e) === i);
    const withMoney = uniq(to);
    if (withMoney.length) MailApp.sendEmail({ to: withMoney.join(","), name: "Selam Village Families", subject: subject, body: line + money + tail });
    const noMoney = uniq(managers).filter(e => withMoney.indexOf(e) < 0);
    if (noMoney.length) MailApp.sendEmail({ to: noMoney.join(","), name: "Selam Village Families", subject: subject, body: line + tail });
  } catch (err) {}
}

function countAlerts_(daysWanted, who) {
  const days = Math.min(400, Math.max(1, Number(daysWanted) || 30));
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(COUNT_SHEET);
  const out = [];
  if (sh && sh.getLastRow() >= 2) {
    const t = readTable_(COUNT_SHEET), h = t.headers, tz = Session.getScriptTimeZone();
    const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - (days - 1));
    const money = who.role !== "manager";
    for (let i = t.rows.length - 1; i >= 0 && out.length < 1000; i--) {
      const r = t.rows[i], g = n => r[h.indexOf(n)], str = n => String(g(n) == null ? "" : g(n)).replace(/^'/, "");
      const time = g("Time");
      if (time instanceof Date && time < since) break;
      const o = { id: str("ID"), time: time instanceof Date ? Utilities.formatDate(time, tz, "yyyy-MM-dd HH:mm") : str("Time"), by: str("By"), role: str("Role"),
        kind: str("Kind") || "Count", place: str("Place"), item: str("Item"), unit: str("Unit"), system: Number(g("System")) || 0, counted: Number(g("Counted")) || 0, diff: Number(g("Difference")) || 0 };
      if (money) o.value = g("Value") === "" ? null : Number(g("Value")) || 0;
      out.push(o);
    }
  }
  return { counts: out, days: days };
}

// Stock used by order lines (menu items linked to a stock item)
function stockNeeded_(lines, menu) {
  const byId = {};
  menu.items.forEach(m => { byId[m.id] = m; });
  const need = {};
  lines.forEach(l => {
    const m = byId[l.id];
    if (!m) return;
    (m.recipe || []).forEach(r => { need[r.id] = (need[r.id] || 0) + l.qty * r.qty; });
  });
  return Object.keys(need).map(id => ({ id: id, qty: Math.round(need[id] * 1000) / 1000 }));
}

/* Changes the stock and writes each change to "Stock moves". The caller holds the script lock.
 * sign −1 takes away (sales), +1 adds (deliveries, cancelled orders, count differences).
 * Stock may go below zero: the sale still goes through, and the owner sees the shortage. */
function moveStock_(changes, sign, reason, ref, by, strict, place) {
  changes = (changes || []).filter(c => c.qty);
  if (!changes.length) return;
  const t = stockTable_();
  const store = place === "warehouse";
  const iId = t.headers.indexOf("ID"), iQ = t.headers.indexOf(store ? "Warehouse" : "In stock");
  const moves = [];
  changes.forEach(c => {
    const i = t.rows.findIndex(r => String(r[iId]) === c.id);
    if (i < 0) { if (strict) throw new Error("No such stock item"); return; }
    const s = stockObj_(t.headers, t.rows[i]);
    const after = Math.round(((store ? s.warehouse : s.inStock) + sign * c.qty) * 1000) / 1000;
    t.rows[i][iQ] = after;
    t.sheet.getRange(i + 2, iQ + 1).setValue(after);
    moves.push([new Date(), store ? "warehouse" : s.store, s.id, s.name, sign * c.qty, after, reason, ref || "", by || ""]);
  });
  if (moves.length) {
    const m = sheet_(MOVES_SHEET, MOVES_HEADERS);
    m.getRange(m.getLastRow() + 1, 1, moves.length, MOVES_HEADERS.length).setValues(moves);
  }
  if (sign < 0 && !store) autoRequest_(changes.map(c => c.id));
}

/* When sales (or a breakage) take a shelf down to its "Low at" level, a request to the store is made by itself,
 * one per department, unless that item is already asked for in a request still open. It asks for enough to get
 * back to twice the low level. The caller holds the script lock. */
function autoRequest_(ids) {
  const stock = listStock_().filter(s => ids.indexOf(s.id) >= 0 && s.active && s.lowAt !== "" && s.inStock <= s.lowAt);
  if (!stock.length) return;
  const t = reqTable_();
  const open = {};
  t.rows.forEach((r, i) => {
    const q = reqObj_(t, i);
    if (q.status === "Requested" || q.status === "Supplied") q.lines.forEach(l => { open[l.id] = true; });
  });
  const byDept = {};
  stock.filter(s => !open[s.id]).forEach(s => {
    const qty = Math.max(1, Math.round((2 * s.lowAt - s.inStock) * 1000) / 1000);
    (byDept[s.store] = byDept[s.store] || []).push({ id: s.id, name: s.name, unit: s.unit, asked: qty, given: "", got: "" });
  });
  Object.keys(byDept).forEach(dept => {
    const values = { ID: "Q-" + Utilities.getUuid().replace(/-/g, "").slice(0, 6).toUpperCase(), Created: new Date(), Status: "Requested", Dept: dept,
      "Requested by": AUTO_REQUESTER, Lines: JSON.stringify(byDept[dept]), Note: "Below the low level after sales",
      History: stamp_(AUTO_REQUESTER, "Requested") };
    t.sheet.appendRow(t.headers.map(h => (values[h] === undefined ? "" : values[h])));
  });
}
const AUTO_REQUESTER = "Automatic";

function stockMoves_(n) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MOVES_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  const last = sh.getLastRow(), first = Math.max(2, last - n + 1);
  const tz = Session.getScriptTimeZone();
  return sh.getRange(first, 1, last - first + 1, MOVES_HEADERS.length).getValues().reverse().map(r => ({
    time: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, "yyyy-MM-dd HH:mm") : String(r[0]),
    store: String(r[1]), id: String(r[2]), name: String(r[3]), change: Number(r[4]) || 0, after: Number(r[5]) || 0,
    reason: String(r[6]), ref: String(r[7]), by: String(r[8]),
  }));
}

/* ---------- Website food orders take stock too ----------
 * Called when an order from menu.html is accepted into the kitchen (cash orders at once, telebirr orders once paid),
 * and again with +1 if it is rejected or cancelled. The "Stock" column of the Food orders sheet remembers which. */
function foodStock_(t, i, sign, by) {
  const iSt = t.headers.indexOf("Stock");
  if (iSt < 0) return;
  const taken = String(t.rows[i][iSt]) === "taken";
  if ((sign < 0 && taken) || (sign > 0 && !taken)) return;
  let items = [];
  try { items = JSON.parse(t.rows[i][t.headers.indexOf("Items data")] || "[]"); } catch (err) {}
  moveStock_(stockNeeded_(items, readMenu_(false)), sign, sign < 0 ? "Sale" : "Cancelled", String(t.rows[i][t.headers.indexOf("Code")]), by);
  setCells_(t, i, { Stock: sign < 0 ? "taken" : "returned" });
}

/* ---------- Numbers for the owner's Overview ---------- */
function floorStats_(keys) {
  const idx = {};
  keys.forEach((d, i) => { idx[d] = i; });
  const perDay = keys.map(d => ({ day: d, main: 0, butcher: 0 }));
  const byWaiter = {}, byMethod = {}, items = {}, kg = { ox: 0, goat: 0, sheep: 0 };
  let tickets = 0, main = 0, butcher = 0, unpaid = 0, cancelled = 0;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABLE_SHEET);
  if (sh && sh.getLastRow() > 1) {
    const t = tableTable_();
    t.rows.forEach((r, i) => {
      const o = ticketObj_(t, i);
      const day = String(o.Received).slice(0, 10);
      if (idx[day] == null) return;
      if (o.Status === "Cancelled") { cancelled++; return; }
      tickets++;
      const m = Number(o["Main total"]) || 0, b = Number(o["Butcher total"]) || 0;
      main += m; butcher += b;
      perDay[idx[day]].main += m; perDay[idx[day]].butcher += b;
      if (o.Status === "Open") unpaid += m - (+o["Main paid"] || 0) + b - (+o["Butcher paid"] || 0);
      byWaiter[o.Waiter] = (byWaiter[o.Waiter] || 0) + m + b;
      if (o.payLog && o.payLog.length) o.payLog.forEach(x => { byMethod[x.m] = (byMethod[x.m] || 0) + (+x.amt || 0); });
      else {
        if (+o["Main paid"] > 0) byMethod[o["Main payment"]] = (byMethod[o["Main payment"]] || 0) + (+o["Main paid"]);
        if (+o["Butcher paid"] > 0) byMethod[o["Butcher payment"]] = (byMethod[o["Butcher payment"]] || 0) + (+o["Butcher paid"]);
      }
      o.items.forEach(l => {
        const k = (l.en || l.am) + (l.kg ? " (kg)" : "");
        items[k] = round2_((items[k] || 0) + l.qty);
        if (l.kg && kg[l.meat] != null) kg[l.meat] = round2_(kg[l.meat] + l.qty);
      });
    });
  }
  const pairs = (o, n) => Object.keys(o).map(k => [k, round2_(o[k])]).sort((a, b) => b[1] - a[1]).slice(0, n || 10);
  return { tickets, main: round2_(main), butcher: round2_(butcher), unpaid: round2_(unpaid), cancelled, perDay,
    byWaiter: pairs(byWaiter), byMethod: pairs(byMethod), topItems: pairs(items, 12), kg: kg,
    lowStock: listStock_().filter(s => s.active && s.lowAt !== "" && s.inStock <= s.lowAt).map(s => [s.name, s.inStock, s.unit]) };
}

/* ---------- helper: columns added in later versions go at the end of an older sheet ---------- */
function ensureCols_(sheet, headers) {
  const have = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
  const missing = headers.filter(h => have.indexOf(h) < 0);
  if (missing.length) sheet.getRange(1, have.filter(String).length + 1, 1, missing.length).setValues([missing]).setFontWeight("bold");
}

/* ======================================================================
 * Staff KPIs (owner and general manager). Only counts and minutes, never money.
 * Times come from the History column: every step is stamped "yyyy-MM-dd HH:mm  what (who)".
 * ==================================================================== */
const READY_TARGET = { kitchen: 20, bar: 5, butcher: 15 }; // minutes from order to ready that count as "on time"

function kpis_(daysWanted) {
  const days = Math.min(Math.max(Number(daysWanted) || 7, 1), 90);
  const tz = Session.getScriptTimeZone();
  const keyOf = d => Utilities.formatDate(d, tz, "yyyy-MM-dd");
  const first = keyOf(new Date(Date.now() - (days - 1) * 864e5));
  const minOf = s => Date.parse(String(s).replace(" ", "T") + ":00Z") / 60000; // both sides are hotel time, so the difference is right
  const lines = h => String(h || "").split("\n").map(l => {
    const m = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2})  (.*) \(([^()]*)\)$/.exec(l);
    return m ? { t: minOf(m[1]), what: m[2], who: m[3] } : null;
  }).filter(Boolean);
  const avg = a => (a.length ? Math.round(a.reduce((n, x) => n + x, 0) / a.length) : null);
  const get = (o, k, init) => (o[k] = o[k] || init());

  // Tables: waiters, stations, the people at the stations, cashiers
  const waiters = {}, stations = {}, people = {}, cashiers = {};
  STATIONS.forEach(st => { stations[st] = { tickets: 0, mins: [], late: 0 }; });
  let rounds = 0, cancelled = 0;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABLE_SHEET);
  if (sh && sh.getLastRow() > 1) {
    const t = recentTickets_(20000);
    const iR = t.headers.indexOf("Received");
    t.rows.forEach((r, i) => {
      if (!(r[iR] instanceof Date) || keyOf(r[iR]) < first) return;
      const o = ticketObj_(t, i);
      const w = get(waiters, o.Waiter || "?", () => ({ rounds: 0, tables: {}, dishes: 0, serve: [], cancelled: 0 }));
      if (o.Status === "Cancelled") { w.cancelled++; cancelled++; return; }
      rounds++;
      w.rounds++;
      w.tables[keyOf(r[iR]) + "|" + o.Table] = 1;
      o.items.forEach(l => { w.dishes += l.kg ? 1 : l.qty; });
      const start = minOf(Utilities.formatDate(r[iR], tz, "yyyy-MM-dd HH:mm"));
      const ready = {}, served = {};
      lines(o.History).forEach(h => {
        let m = /^(kitchen|bar|butcher): (Ready|Served)$/.exec(h.what);
        if (m && m[2] === "Ready" && !ready[m[1]]) {
          ready[m[1]] = 1;
          const min = Math.max(0, h.t - start);
          stations[m[1]].mins.push(min);
          if (min > READY_TARGET[m[1]]) stations[m[1]].late++;
          const p = get(people, h.who + "|" + m[1], () => ({ name: h.who, station: m[1], n: 0, mins: [] }));
          p.n++; p.mins.push(min);
        }
        if (m && m[2] === "Served" && !served[m[1]]) { served[m[1]] = 1; w.serve.push(Math.max(0, h.t - start)); }
        m = /^(Main|Butcher) part paid/.exec(h.what);
        if (m) { const c = get(cashiers, h.who, () => ({ main: 0, butcher: 0 })); c[m[1] === "Main" ? "main" : "butcher"]++; }
      });
      Object.keys(o.stations).forEach(st => { if (stations[st]) stations[st].tickets++; });
    });
  }

  // Website food orders (kitchen)
  const f = foodStats_(dayKeys_(days));

  // Rooms: who confirms, checks in and checks out
  const roomPeople = {};
  let checkins = 0;
  const rs = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.Rooms);
  if (rs && rs.getLastRow() > 1) {
    const t = resTable_();
    const iH = t.headers.indexOf("History");
    t.rows.forEach(r => lines(r[iH]).forEach(h => {
      if (keyOf(new Date(h.t * 60000)) < first) return;
      const m = /^(Confirmed|Checked in|Checked out)\b/.exec(h.what);
      if (!m || h.who === "customer" || h.who === "telebirr" || h.who === "system") return;
      const p = get(roomPeople, h.who, () => ({ confirmed: 0, checkins: 0, checkouts: 0 }));
      if (m[1] === "Confirmed") p.confirmed++;
      if (m[1] === "Checked in") { p.checkins++; checkins++; }
      if (m[1] === "Checked out") p.checkouts++;
    }));
  }
  let occupancy = null;
  try { occupancy = roomStats_(dayKeys_(days)).occupancy; } catch (err) {}

  // Bar stock counts: units missing or extra, by who counted
  const counters = {};
  stockMoves_(5000).forEach(m => {
    if (m.reason !== "Count" || m.time.slice(0, 10) < first) return;
    const c = get(counters, m.by || "?", () => ({ counts: 0, missing: 0, extra: 0 }));
    c.counts++;
    if (m.change < 0) c.missing = round2_(c.missing - m.change); else c.extra = round2_(c.extra + m.change);
  });

  const allServe = [].concat.apply([], Object.keys(waiters).map(k => waiters[k].serve));
  return {
    days: days,
    tiles: { rounds: rounds, cancelled: cancelled, avgServe: avg(allServe), onlineOrders: f.orders, onlineReady: f.avgReadyMinutes,
      checkins: checkins, occupancy: occupancy },
    targets: READY_TARGET,
    waiters: Object.keys(waiters).map(k => ({ name: k, rounds: waiters[k].rounds, tables: Object.keys(waiters[k].tables).length,
      dishes: round2_(waiters[k].dishes), avgServe: avg(waiters[k].serve), cancelled: waiters[k].cancelled })).sort((a, b) => b.rounds - a.rounds),
    stations: STATIONS.map(st => ({ station: st, tickets: stations[st].tickets, ready: stations[st].mins.length, avgReady: avg(stations[st].mins),
      slowest: stations[st].mins.length ? Math.max.apply(null, stations[st].mins) : null,
      onTime: stations[st].mins.length ? Math.round(100 * (1 - stations[st].late / stations[st].mins.length)) : null })),
    stationPeople: Object.keys(people).map(k => ({ name: people[k].name, station: people[k].station, n: people[k].n, avgReady: avg(people[k].mins) }))
      .sort((a, b) => b.n - a.n),
    cashiers: Object.keys(cashiers).map(k => ({ name: k, main: cashiers[k].main, butcher: cashiers[k].butcher })),
    online: { orders: f.orders, rejected: f.rejected, avgReady: f.avgReadyMinutes },
    rooms: Object.keys(roomPeople).map(k => Object.assign({ name: k }, roomPeople[k])).sort((a, b) => b.checkins - a.checkins),
    stock: Object.keys(counters).map(k => Object.assign({ name: k }, counters[k])),
  };
}

function dayKeys_(days) {
  const tz = Session.getScriptTimeZone(), keys = [];
  for (let i = days - 1; i >= 0; i--) keys.push(Utilities.formatDate(new Date(Date.now() - i * 864e5), tz, "yyyy-MM-dd"));
  return keys;
}

/* ======================================================================
 * Holiday planner (general manager and admin; the owner can look)
 * One row per absence in the "Staff leave" sheet: who, from, to (both days included), type and a note.
 * ==================================================================== */
const LEAVE_SHEET = "Staff leave";
const LEAVE_HEADERS = ["ID", "User", "Name", "Role", "From", "To", "Type", "Note", "Added by", "Added"];
const LEAVE_TYPES = ["Holiday", "Day off", "Sick", "Training", "Other"];

function leaveRows_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LEAVE_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  const tz = Session.getScriptTimeZone();
  const day = v => (v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd") : String(v).replace(/^'/, "").slice(0, 10));
  return sh.getRange(2, 1, sh.getLastRow() - 1, LEAVE_HEADERS.length).getValues().filter(r => r[0]).map(r => ({
    id: String(r[0]), user: String(r[1]), name: String(r[2]), role: String(r[3]), from: day(r[4]), to: day(r[5]),
    type: String(r[6]), note: String(r[7]).replace(/^'/, ""), by: String(r[8]),
  }));
}

// Absences from 30 days ago on, and the active staff (to plan for)
function listLeave_() {
  const since = Utilities.formatDate(new Date(Date.now() - 30 * 864e5), Session.getScriptTimeZone(), "yyyy-MM-dd");
  return { leave: leaveRows_().filter(l => l.to >= since).sort((a, b) => a.from.localeCompare(b.from)),
    staff: publicStaff_().filter(s => s.active), types: LEAVE_TYPES };
}

function saveLeave_(data, who) {
  const s = staffList_().filter(x => x.user === String(data.user || ""))[0];
  if (!s) throw new Error("Choose the staff member.");
  const from = String(data.from || ""), to = String(data.to || data.from || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw new Error("LEAVE_DATES");
  if (who.role === "manager" && TEAM_ROLES.indexOf(s.role) < 0) throw new Error("MANAGER_ROLES");
  const type = LEAVE_TYPES.indexOf(data.type) >= 0 ? data.type : "Holiday";
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const clash = leaveRows_().filter(l => l.user === s.user && l.from <= to && l.to >= from)[0];
    if (clash) throw new Error("LEAVE_OVERLAP:" + clash.from + " – " + clash.to);
    const sh = sheet_(LEAVE_SHEET, LEAVE_HEADERS);
    sh.appendRow(["l" + Utilities.getUuid().replace(/-/g, "").slice(0, 8), s.user, s.name, s.role, "'" + from, "'" + to, type,
      safe_(String(data.note || "").trim().slice(0, 200)), who.name, new Date()]);
  } finally {
    lock.releaseLock();
  }
}

function deleteLeave_(data) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LEAVE_SHEET);
  if (!sh || sh.getLastRow() < 2) return;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0]));
  const i = ids.indexOf(String(data.id));
  if (i >= 0) sh.deleteRow(i + 2);
}

// Who is away on a day (yyyy-MM-dd)
const awayOn_ = (leave, day) => leave.filter(l => l.from <= day && l.to >= day);

/* ======================================================================
 * Departments: KPIs and "what to improve" (owner, general manager, admin)
 * Each to-do is { level: "warn" | "info" | "good", t: English text with {placeholders}, v: values }:
 * the admin page translates the text and fills in the values. Money lines are left out for the general manager.
 * ==================================================================== */
function insights_(daysWanted, who, kpis) {
  const money = who.role !== "manager";
  const k = kpis || kpis_(daysWanted);
  const days = k.days;
  const tz = Session.getScriptTimeZone();
  const todayKey = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  const todo = (level, t, v) => ({ level: level, t: t, v: v || {} });
  const depts = [];
  const live = listTable_().tickets.filter(t => t.Status === "Open");
  const age = t => (+t.ageMin || 0);

  // Waiters
  {
    const list = [], served = k.waiters.filter(w => w.avgServe != null && w.rounds >= 5);
    const team = served.length ? Math.round(served.reduce((n, w) => n + w.avgServe, 0) / served.length) : null;
    served.forEach(w => { if (team && w.avgServe > team * 1.3 && w.avgServe - team >= 5)
      list.push(todo("warn", "{name} takes {m} min from order to served (team average {t} min). Pair them with a faster colleague at busy times.", { name: w.name, m: w.avgServe, t: team })); });
    k.waiters.forEach(w => { const all = w.rounds + w.cancelled; if (all >= 10 && w.cancelled / all > 0.05)
      list.push(todo("warn", "{name} cancelled {n} of {r} rounds. Check how they take orders.", { name: w.name, n: w.cancelled, r: all })); });
    const waiting = live.reduce((n, t) => n + Object.keys(t.stations).filter(s => t.stations[s] === "Ready").length, 0);
    if (waiting) list.push(todo("warn", "Right now {n} dishes are ready and waiting for a waiter.", { n: waiting }));
    depts.push({ key: "waiters", kpis: [["Rounds", k.tiles.rounds], ["Order to served", k.tiles.avgServe == null ? "–" : k.tiles.avgServe + " min"], ["Cancelled rounds", k.tiles.cancelled]], todo: list });
  }

  // Kitchen, bar, butcher counter
  k.stations.forEach(s => {
    const target = READY_TARGET[s.station], list = [];
    if (s.onTime != null && s.ready >= 5 && s.onTime < 80)
      list.push(todo("warn", "Only {p}% of rounds were ready within {m} min. Look at staffing and preparation for the busy hours.", { p: s.onTime, m: target }));
    if (s.slowest != null && s.slowest > target * 3) list.push(todo("info", "The slowest round took {m} min.", { m: s.slowest }));
    const late = live.filter(t => t.stations[s.station] === "New" && age(t) > target * 2).length;
    if (late) list.push(todo("warn", "Right now {n} rounds have waited more than {m} min.", { n: late, m: target * 2 }));
    if (s.station === "kitchen" && k.online.orders >= 10 && k.online.rejected / k.online.orders > 0.1)
      list.push(todo("warn", "{n} of {o} online orders were rejected. Mark dishes as finished for today earlier.", { n: k.online.rejected, o: k.online.orders }));
    depts.push({ key: s.station, kpis: [["Rounds", s.tickets], ["Order to ready", s.avgReady == null ? "–" : s.avgReady + " min"], ["On time", s.onTime == null ? "–" : s.onTime + "%"]], todo: list });
  });

  // Cashiers
  {
    const list = [];
    const old = live.filter(t => age(t) > 180);
    if (old.length) list.push(todo("warn", "{n} rounds are still not paid after 3 hours.", { n: old.length }));
    if (money) {
      const due = live.reduce((n, t) => n + (+t["Main total"] || 0) - (+t["Main paid"] || 0) + (+t["Butcher total"] || 0) - (+t["Butcher paid"] || 0), 0);
      if (due > 0) list.push(todo("info", "ETB {a} is waiting to be paid on open tables.", { a: round2_(due) }));
    }
    depts.push({ key: "cashiers", kpis: k.cashiers.map(c => [c.name, c.main + c.butcher]), todo: list });
  }

  // Bar stock
  {
    const list = [], stock = listStock_().filter(s => s.active);
    const low = stock.filter(s => s.lowAt !== "" && s.inStock <= s.lowAt && s.inStock >= 0);
    if (low.length) list.push(todo("warn", "Reorder: {list}.", { list: low.map(s => s.name + " (" + s.inStock + ")").join(", ") }));
    stock.filter(s => s.inStock < 0).forEach(s => list.push(todo("warn", "{name} is below zero: a delivery was probably not registered.", { name: s.name })));
    k.stock.forEach(c => { if (c.missing > 0) list.push(todo("warn", "{n} units were missing at the shelf counts done by {name}.", { n: c.missing, name: c.name })); });
    if (money) {
      const price = {};
      stock.forEach(s => { price[s.id] = Number(s.buyPrice) || 0; });
      const first = Utilities.formatDate(new Date(Date.now() - (days - 1) * 864e5), tz, "yyyy-MM-dd");
      const lost = stockMoves_(5000).filter(m => m.reason === "Count" && m.change < 0 && m.time.slice(0, 10) >= first)
        .reduce((n, m) => n - m.change * (price[m.id] || 0), 0);
      if (lost > 0) list.push(todo("warn", "Stock missing at counts is worth about ETB {a} at buying price.", { a: round2_(lost) }));
    }
    depts.push({ key: "stock", kpis: [["Items", stock.length], ["Low stock", low.length], ["Counts", k.stock.reduce((n, c) => n + c.counts, 0)]], todo: list });
  }

  // Rooms
  {
    const list = [];
    if (k.tiles.occupancy != null && k.tiles.occupancy < 50)
      list.push(todo("info", "Occupancy is {p}%. Consider promoting the day package, or the rooms on the website.", { p: k.tiles.occupancy }));
    let pending = 0;
    try {
      const t = resTable_();
      const iS = t.headers.indexOf("Status"), iR = t.headers.indexOf("Received");
      pending = t.rows.filter(r => String(r[iS]) === "Pending" && r[iR] instanceof Date && Date.now() - r[iR].getTime() > 864e5).length;
    } catch (err) {}
    if (pending) list.push(todo("warn", "{n} room bookings have waited more than a day for confirmation.", { n: pending }));
    depts.push({ key: "rooms", kpis: [["Occupancy", k.tiles.occupancy == null ? "–" : k.tiles.occupancy + "%"], ["Guests checked in", k.tiles.checkins]], todo: list });
  }

  // Sales (not for the general manager)
  if (money) {
    const list = [];
    const keys = dayKeys_(days * 2);
    const f = floorStats_(keys);
    const before = f.perDay.slice(0, days).reduce((n, d) => n + d.main + d.butcher, 0);
    const now = f.perDay.slice(days).reduce((n, d) => n + d.main + d.butcher, 0);
    if (before > 0) {
      const p = Math.round(((now - before) / before) * 100);
      if (p <= -10) list.push(todo("warn", "Restaurant sales are down {p}% compared with the {d} days before.", { p: -p, d: days }));
      else if (p >= 10) list.push(todo("good", "Restaurant sales are up {p}% compared with the {d} days before.", { p: p, d: days }));
    }
    const fs = floorStats_(dayKeys_(days));
    if (fs.topItems.length) list.push(todo("info", "Most ordered: {list}.", { list: fs.topItems.slice(0, 3).map(x => x[0]).join(", ") }));
    depts.push({ key: "sales", kpis: [["Restaurant sales", "ETB " + round2_(now)], ["Kitchen & bar", "ETB " + fs.main], ["Butcher dishes", "ETB " + fs.butcher]], todo: list });
  }

  // Team: holidays today, and days ahead with nobody for a role
  {
    const list = [], leave = leaveRows_(), staff = publicStaff_().filter(s => s.active && TEAM_ROLES.indexOf(s.role) >= 0);
    const away = awayOn_(leave, todayKey);
    if (away.length) list.push(todo("info", "Away today: {list}.", { list: away.map(l => l.name).join(", ") }));
    const roles = {};
    staff.forEach(s => { (roles[s.role] = roles[s.role] || []).push(s.user); });
    const gaps = [];
    for (let i = 0; i < 14 && gaps.length < 6; i++) {
      const d = Utilities.formatDate(new Date(Date.now() + i * 864e5), tz, "yyyy-MM-dd");
      const off = awayOn_(leave, d).map(l => l.user);
      Object.keys(roles).forEach(r => { if (roles[r].every(u => off.indexOf(u) >= 0)) gaps.push({ role: r, day: d }); });
    }
    gaps.forEach(g => list.push(todo("warn", "Nobody is available as {role} on {day}.", { role: g.role, day: g.day })));
    depts.push({ key: "team", kpis: [["Staff", staff.length], ["Away today", away.length]], todo: list });
  }

  return { days: days, depts: depts };
}

/* ======================================================================
 * Tables: the rooms of the restaurant and how many tables each has (set by the general manager or admin)
 * A table is named by its room code and number, e.g. "H1-4" = Traditional hall 1, table 4.
 * ==================================================================== */
const DEFAULT_LAYOUT = [
  { code: "O1", name: "Outdoor 1", am: "ውጪ 1", tables: 8 },
  { code: "O2", name: "Outdoor 2", am: "ውጪ 2", tables: 8 },
  { code: "B", name: "Bar", am: "ባር", tables: 6 },
  { code: "H1", name: "Traditional hall 1", am: "ባህላዊ አዳራሽ 1", tables: 10 },
  { code: "H2", name: "Traditional hall 2", am: "ባህላዊ አዳራሽ 2", tables: 10 },
  { code: "S", name: "Sofa room", am: "የሶፋ ክፍል", tables: 5 },
  { code: "OF", name: "Office", am: "ቢሮ", tables: 2 },
];

function tableLayout_() {
  const assign = waiterRooms_();
  try {
    const saved = JSON.parse(PropertiesService.getScriptProperties().getProperty("TABLE_LAYOUT") || "null");
    if (Array.isArray(saved) && saved.length) return { rooms: saved, isDefault: false, assign: assign };
  } catch (err) {}
  return { rooms: DEFAULT_LAYOUT, isDefault: true, assign: assign };
}

// Waiters per room, set by the manager: { "O1": ["Abebe", "Sara"], ... } (kept apart from the layout, so
// "Back to the default" for the tables does not forget who works where)
function waiterRooms_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("WAITER_ROOMS") || "{}") || {}; } catch (err) { return {}; }
}
function saveAssign_(data) {
  const names = publicStaff_().filter(x => x.active && x.role === "waiter").map(x => x.name);
  const out = {};
  // A key is a whole room ("H1") or one table ("H1-5"); a table key wins over its room
  Object.keys(data.assign || {}).slice(0, 400).forEach(code => {
    const m = String(code).toUpperCase().match(/^([A-Z0-9]{1,4})-(\d{1,2})$/);
    const c = m ? m[1] + "-" + Number(m[2]) : String(code).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    const list = (Array.isArray(data.assign[code]) ? data.assign[code] : []).map(String).filter(n => names.indexOf(n) >= 0);
    if (c && list.length) out[c] = list.filter((n, i) => list.indexOf(n) === i);
  });
  PropertiesService.getScriptProperties().setProperty("WAITER_ROOMS", JSON.stringify(out));
}
const tableLabels_ = rooms => [].concat.apply([], rooms.map(r => { const a = []; for (let i = 1; i <= r.tables; i++) a.push(r.code + "-" + i); return a; }));

function saveLayout_(data) {
  if (data.reset) { PropertiesService.getScriptProperties().deleteProperty("TABLE_LAYOUT"); return; }
  const rooms = (Array.isArray(data.rooms) ? data.rooms : []).slice(0, 20).map(r => ({
    code: String(r.code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4),
    name: String(r.name || "").trim().slice(0, 40), am: String(r.am || "").trim().slice(0, 40),
    tables: Math.min(60, Math.max(0, Math.round(Number(r.tables) || 0))),
  }));
  if (!rooms.length) throw new Error("LAYOUT_EMPTY");
  const codes = {};
  rooms.forEach(r => {
    if (!r.code || !r.name) throw new Error("LAYOUT_ROOM");
    if (codes[r.code]) throw new Error("LAYOUT_CODE:" + r.code);
    codes[r.code] = 1;
  });
  PropertiesService.getScriptProperties().setProperty("TABLE_LAYOUT", JSON.stringify(rooms));
}

/* ======================================================================
 * Joined tables: a big group pushes two (or more) tables together. The waiter or the cashier joins one table
 * to another: its open orders move to the other table, and it becomes one table with one number and one bill.
 * New orders sent to the joined table go to the main table. The join ends when the bill is paid, or with "Separate".
 * Kept as { "H1-6": { into: "H1-5", at: <ms>, by: "Abebe" } } in the script properties.
 * ==================================================================== */
const JOIN_HOURS = 16;
function joinsRaw_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("TABLE_JOINS") || "{}") || {}; } catch (err) { return {}; }
}
function saveJoins_(j) { PropertiesService.getScriptProperties().setProperty("TABLE_JOINS", JSON.stringify(j)); }
// Only the joins that still make sense (not too old, both tables still in the layout)
function joinMap_() {
  const raw = joinsRaw_(), labels = tableLabels_(tableLayout_().rooms), out = {};
  Object.keys(raw).forEach(k => {
    const j = raw[k];
    if (j && labels.indexOf(k) >= 0 && labels.indexOf(j.into) >= 0 && Date.now() - (+j.at || 0) < JOIN_HOURS * 3600 * 1000) out[k] = j.into;
  });
  return out;
}
const hostOf_ = label => joinMap_()[label] || label;

function joinTables_(data, who) {
  const labels = tableLabels_(tableLayout_().rooms);
  const from = String(data.from || ""), into0 = String(data.into || "");
  [from, into0].forEach(x => { if (labels.indexOf(x) < 0) throw new Error("UNKNOWN_TABLE:" + x); });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const map = joinMap_(), into = map[into0] || into0;
    if (from === into || map[from] === into) throw new Error("JOIN_SAME");
    const pays = tpayTable_();
    const iT = pays.headers.indexOf("Table"), iS = pays.headers.indexOf("Status");
    if (pays.rows.some(r => String(r[iT]).replace(/^'/, "") === from && String(r[iS]) === "Waiting")) throw new Error("JOIN_TELEBIRR");
    // the tables already joined to "from" come along
    const moving = [from].concat(Object.keys(map).filter(k => map[k] === from));
    const t = recentTickets_(3000);
    const iTab = t.headers.indexOf("Table"), iSt = t.headers.indexOf("Status");
    for (let i = 0; i < t.rows.length; i++) {
      if (String(t.rows[i][iSt]) === "Open" && moving.indexOf(String(t.rows[i][iTab])) >= 0) {
        const was = String(t.rows[i][iTab]);
        setCells_(t, i, { Table: into });
        appendHistory_(t, i, stamp_(who.name, "Table " + was + " joined to table " + into));
      }
    }
    const raw = {};
    Object.keys(map).forEach(k => { raw[k] = joinsRaw_()[k]; });
    moving.forEach(k => { raw[k] = { into: into, at: Date.now(), by: who.name }; });
    saveJoins_(raw);
  } finally {
    lock.releaseLock();
  }
}
// "Separate": the tables joined to this one (or this one, if it is joined) become free tables again.
// The orders stay on the main table's bill.
function splitTable_(data, who) {
  const label = String(data.table || ""), map = joinMap_(), host = map[label] || label;
  const out = {};
  Object.keys(map).forEach(k => { if (map[k] !== host || (label !== host && k !== label)) out[k] = joinsRaw_()[k]; });
  saveJoins_(out);
}
// When a main table has nothing open any more (all paid), its joined tables are free again
function releaseJoins_(t, tables) {
  const map = joinMap_(), hosts = tables.filter(x => Object.keys(map).some(k => map[k] === x));
  if (!hosts.length) return;
  const iTab = t.headers.indexOf("Table"), iSt = t.headers.indexOf("Status");
  const stillOpen = h => t.rows.some(r => String(r[iTab]) === h && String(r[iSt]) === "Open");
  const done = hosts.filter(h => !stillOpen(h));
  if (!done.length) return;
  const raw = joinsRaw_(), out = {};
  Object.keys(map).forEach(k => { if (done.indexOf(map[k]) < 0) out[k] = raw[k]; });
  saveJoins_(out);
}

/* ======================================================================
 * telebirr at the table: the waiter shows the guest a QR code with the bill; the guest pays on their phone.
 * The bill is everything still unpaid on the table (kitchen & bar and butcher). Once telebirr says it is paid,
 * both parts of those rounds are marked paid, and the waiter's and the cashiers' screens show it.
 * ==================================================================== */
const TPAY_SHEET = "Table payments";
const TPAY_HEADERS = ["Ref", "Created", "Status", "Table", "Codes", "Amount", "Waiter", "Pay URL", "Hold until", "Paid at", "Trans ID", "Note", "Picks"];
const TPAY_MINUTES = 15;

function tpayTable_() {
  const sheet = sheet_(TPAY_SHEET, TPAY_HEADERS);
  const t = readTable_(TPAY_SHEET);
  return { sheet: sheet, headers: t.headers, rows: t.rows };
}
function tpayObj_(t, i) {
  const r = t.rows[i], h = n => r[t.headers.indexOf(n)];
  const tz = Session.getScriptTimeZone();
  const time = v => (v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd HH:mm") : String(v || ""));
  return { ref: String(h("Ref")), created: time(h("Created")), status: String(h("Status")), table: String(h("Table")).replace(/^'/, ""),
    codes: String(h("Codes")).split(",").filter(String), amount: Number(h("Amount")) || 0, waiter: String(h("Waiter")),
    url: String(h("Pay URL")), paidAt: time(h("Paid at")), note: String(h("Note") || ""), picks: picksOf_(t.headers.indexOf("Picks") >= 0 ? h("Picks") : "") };
}
const picksOf_ = v => { try { const p = JSON.parse(String(v || "") || "null"); return Array.isArray(p) ? p : null; } catch (err) { return null; } };
// Unpaid amount still on the open rounds of a table
function tableDue_(tickets, table) {
  const list = tickets.filter(t => t.Status === "Open" && t.Table === table);
  const due = list.reduce((n, t) => n + Math.max(0, partLeft_(t, "Main")) + Math.max(0, partLeft_(t, "Butcher")), 0);
  return { codes: list.filter(t => partLeft_(t, "Main") > 0.004 || partLeft_(t, "Butcher") > 0.004).map(t => t.Code), due: round2_(round2_(due) * (1 + VAT_RATE)) }; // VAT included
}

function tablePayStart_(data, who) {
  const tb = telebirrConfig_();
  if (!tb.live) throw new Error("TELEBIRR_OFF");
  const table = hostOf_(String(data.table || ""));
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let ref, amount, codes, picks;
  try {
    const t = recentTickets_(600);
    const tickets = t.rows.map((r, i) => ticketObj_(t, i));
    const d = tableDue_(tickets, table);
    // split bill: the guest pays only the chosen lines
    picks = Array.isArray(data.picks) ? data.picks.slice(0, 300).map(p => ({ code: String(p.code), i: Number(p.i), qty: Number(p.qty) || 0 }))
      .filter(p => p.qty > 0 && d.codes.indexOf(p.code) >= 0) : null;
    if (picks && !picks.length) throw new Error("SPLIT_EMPTY");
    if (!(d.due > 0)) throw new Error("NOTHING_DUE");
    amount = picks ? picksDue_(tickets, picks) : d.due; codes = picks ? picks.map(p => p.code).filter((c, k, a) => a.indexOf(c) === k) : d.codes;
    if (!(amount > 0)) throw new Error("SPLIT_EMPTY");
    // the same bill is still waiting: show the same QR code again
    const p = tpayTable_();
    for (let i = p.rows.length - 1; i >= 0; i--) {
      const o = tpayObj_(p, i);
      const hold = p.rows[i][p.headers.indexOf("Hold until")];
      if (o.table === table && o.status === "Waiting" && o.amount === amount && JSON.stringify(o.picks || null) === JSON.stringify(picks) && hold instanceof Date && hold.getTime() > Date.now()) return o;
    }
    ref = "TP" + Utilities.getUuid().replace(/-/g, "").slice(0, 12).toUpperCase();
    ensureCols_(p.sheet, TPAY_HEADERS);
    p.sheet.appendRow([ref, new Date(), "Starting", "'" + table, codes.join(","), amount, who.name, "", new Date(Date.now() + TPAY_MINUTES * 60000), "", "", "", picks ? JSON.stringify(picks) : ""]);
  } finally {
    lock.releaseLock();
  }
  const site = String(data.site || "").replace(/[?#].*$/, "").replace(/[^/]*$/, "");
  let url;
  try {
    url = tbCreateCheckout_(tb, ref, "Selam Village, table " + table, amount.toFixed(2), ScriptApp.getService().getUrl() + "?action=telebirrNotify",
      site + "index.html", TPAY_MINUTES);
  } catch (err) {
    console.error(err);
    setTpay_(ref, { Status: "Failed", Note: "telebirr did not answer" });
    throw new Error("PAY_FAILED");
  }
  setTpay_(ref, { Status: "Waiting", "Pay URL": url });
  const p = tpayTable_();
  return tpayObj_(p, p.rows.findIndex(r => String(r[0]) === ref));
}

function setTpay_(ref, values) {
  const p = tpayTable_();
  const i = p.rows.findIndex(r => String(r[0]) === ref);
  if (i < 0) return;
  Object.keys(values).forEach(h => { const c = p.headers.indexOf(h); if (c >= 0) p.sheet.getRange(i + 2, c + 1).setValue(values[h]); });
}

// Asks telebirr (only while the payment is waiting) and marks the rounds paid
function tablePayStatus_(ref) {
  const p = tpayTable_();
  const i = p.rows.findIndex(r => String(r[0]) === String(ref));
  if (i < 0) throw new Error("NOT_FOUND");
  let o = tpayObj_(p, i);
  if (o.status !== "Waiting") return o;
  const tb = telebirrConfig_();
  let q = null;
  try { q = tbQueryOrder_(tb, o.ref); } catch (err) { console.error(err); }
  const hold = p.rows[i][p.headers.indexOf("Hold until")];
  const expired = hold instanceof Date && hold.getTime() < Date.now() - 5 * 60000;
  if (q && q.paid) settleTablePay_(o, q);
  else if ((q && q.failed) || expired) setTpay_(o.ref, { Status: q && q.failed ? "Failed" : "Expired" });
  const p2 = tpayTable_();
  return tpayObj_(p2, p2.rows.findIndex(r => String(r[0]) === o.ref));
}

function settleTablePay_(o, q) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const paid = Number(q.amount || o.amount);
    if (paid + 0.01 < o.amount) { // less than the bill: the cashier must look
      setTpay_(o.ref, { Status: "Check amount", "Paid at": new Date(), "Trans ID": q.transId || "", Note: "Paid " + paid + " ETB of " + o.amount });
      return;
    }
    const t = recentTickets_(3000);
    o.codes.forEach(code => {
      let i;
      try { i = findTicket_(t, code); } catch (err) { return; }
      const tk = ticketObj_(t, i);
      if (tk.Status === "Cancelled") return;
      let mine = null;
      if (o.picks) { mine = {}; o.picks.filter(p => String(p.code) === String(code)).forEach(p => { mine[Number(p.i)] = Number(p.qty) || 0; }); }
      ["Main", "Butcher"].forEach(P => { payPart_(t, i, tk, P, mine, "telebirr", "telebirr · " + o.waiter); });
      appendHistory_(t, i, stamp_("telebirr", "Table paid with telebirr" + (q.transId ? " (transaction " + q.transId + ")" : "") + ", taken by " + o.waiter));
    });
    setTpay_(o.ref, { Status: "Paid", "Paid at": new Date(), "Trans ID": q.transId || "" });
    releaseJoins_(t, [o.table]);
  } finally {
    lock.releaseLock();
  }
}

// For the floor screens: today's telebirr table payments
function recentTablePays_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TPAY_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  const p = tpayTable_();
  const since = Date.now() - 24 * 3600 * 1000;
  const out = [];
  for (let i = p.rows.length - 1; i >= 0 && out.length < 100; i--) {
    const c = p.rows[i][p.headers.indexOf("Created")];
    if (c instanceof Date && c.getTime() < since) break;
    const o = tpayObj_(p, i);
    delete o.url;
    out.push(o);
  }
  return out;
}


/* ======================================================================
 * Store requests: the bar or the kitchen asks the store (inventory person) for items.
 *   Requested → (inventory supplies: store goes down) Supplied → (bar / kitchen counts what arrived: shelf goes up) Received
 * Lines: [{ id, name, unit, asked, given, got }]. A difference between given and got is written down for the owner.
 * ==================================================================== */
function reqTable_() {
  const sheet = sheet_(REQ_SHEET, REQ_HEADERS);
  const t = readTable_(REQ_SHEET);
  return { sheet: sheet, headers: t.headers, rows: t.rows };
}
function reqObj_(t, i) {
  const r = t.rows[i], h = n => r[t.headers.indexOf(n)];
  const tz = Session.getScriptTimeZone();
  const time = v => (v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd HH:mm") : String(v || ""));
  let lines = [];
  try { lines = JSON.parse(String(h("Lines") || "[]")); } catch (err) {}
  const c = h("Created");
  return { id: String(h("ID")), created: time(c), ageMin: c instanceof Date ? Math.round((Date.now() - c.getTime()) / 60000) : 0,
    status: String(h("Status")), dept: String(h("Dept")), by: String(h("Requested by")), lines: lines, note: String(h("Note") || "").replace(/^'/, ""),
    suppliedBy: String(h("Supplied by") || ""), suppliedAt: time(h("Supplied at")), receivedBy: String(h("Received by") || ""),
    receivedAt: time(h("Received at")), difference: String(h("Difference") || "") };
}
const qty3_ = v => Math.round((Number(String(v).replace(",", ".")) || 0) * 1000) / 1000;
// Which department's requests this person may make and receive
function reqDept_(data, who) {
  if (ROLE_DEPT[who.role]) return ROLE_DEPT[who.role];
  if (who.role === "admin" && STORES.indexOf(data.dept) >= 0) return data.dept;
  throw new Error("NOT_ALLOWED");
}

function listStore_(who) {
  const stock = listStock_();
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(REQ_SHEET);
  let requests = [];
  if (sh && sh.getLastRow() >= 2) {
    const t = reqTable_();
    const since = Date.now() - 14 * 864e5;
    for (let i = t.rows.length - 1; i >= 0 && requests.length < 200; i--) {
      const o = reqObj_(t, i), c = t.rows[i][t.headers.indexOf("Created")];
      if (o.status !== "Requested" && o.status !== "Supplied" && c instanceof Date && c.getTime() < since) continue;
      requests.push(o);
    }
  }
  const dept = ROLE_DEPT[who.role];
  return {
    stock: dept ? stock.filter(s => s.store === dept) : stock,
    requests: dept ? requests.filter(r => r.dept === dept) : requests,
    moves: ["admin", "owner", "manager", "inventory"].indexOf(who.role) >= 0 ? stockMoves_(300) : [],
  };
}

function requestStock_(data, who) {
  const dept = reqDept_(data, who);
  const stock = listStock_();
  const seen = {};
  const lines = (Array.isArray(data.lines) ? data.lines : []).slice(0, 60).map(l => {
    const s = stock.filter(x => x.id === String(l.id))[0];
    const q = qty3_(l.qty);
    // something not on the stock list: written by hand; the store hands it over, no stock count moves
    if (!s && !l.id && l.name && q > 0) return { id: "", name: String(l.name).trim().replace(/^[=+\-@]+/, "").slice(0, 60), unit: String(l.unit || "").trim().replace(/^[=+\-@]+/, "").slice(0, 15), asked: q, given: "", got: "", extra: true };
    if (!s || !(q > 0)) return null;
    if (s.store !== dept) throw new Error("WRONG_DEPT:" + s.name);
    if (seen[s.id]) { seen[s.id].asked = qty3_(seen[s.id].asked + q); return null; }
    return (seen[s.id] = { id: s.id, name: s.name, unit: s.unit, asked: q, given: "", got: "" });
  }).filter(Boolean);
  if (!lines.length) throw new Error("EMPTY");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = reqTable_();
    const id = "Q-" + Utilities.getUuid().replace(/-/g, "").slice(0, 6).toUpperCase();
    const values = { ID: id, Created: new Date(), Status: "Requested", Dept: dept, "Requested by": who.name, Lines: JSON.stringify(lines),
      Note: text_(String(data.note || "").trim().slice(0, 300)), History: stamp_(who.name, "Requested") };
    t.sheet.appendRow(t.headers.map(h => (values[h] === undefined ? "" : values[h])));
  } finally {
    lock.releaseLock();
  }
}

function findReq_(t, id) {
  const i = t.rows.findIndex(r => String(r[t.headers.indexOf("ID")]) === String(id));
  if (i < 0) throw new Error("NOT_FOUND");
  return i;
}

// Inventory: hands the items over. lines: [{ id, qty }] (qty may be less than asked, or 0 when there is none)
function supplyRequest_(data, who) {
  if (["admin", "inventory"].indexOf(who.role) < 0) throw new Error("NOT_ALLOWED");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = reqTable_();
    const i = findReq_(t, data.id);
    const r = reqObj_(t, i);
    if (r.status !== "Requested") throw new Error("REQ_STATE");
    const given = {};
    (Array.isArray(data.lines) ? data.lines : []).forEach(l => { given[String(l.id || "x:" + l.name)] = Math.max(0, qty3_(l.qty)); });
    const stock = listStock_();
    r.lines.forEach(l => {
      const k = l.id || "x:" + l.name;
      l.given = given[k] !== undefined ? given[k] : l.asked;
      const s = stock.filter(x => x.id === l.id)[0];
      if (s && l.given > s.warehouse + 1e-9) throw new Error("NOT_ENOUGH:" + s.name + " (" + s.warehouse + ")");
    });
    if (!r.lines.some(l => l.given > 0)) throw new Error("EMPTY");
    moveStock_(r.lines.filter(l => l.id).map(l => ({ id: l.id, qty: l.given })), -1, "To " + r.dept, r.id, who.name, false, "warehouse");
    setCells_(t, i, { Status: "Supplied", Lines: JSON.stringify(r.lines), "Supplied by": who.name, "Supplied at": new Date() });
    const short = r.lines.filter(l => l.given < l.asked).map(l => l.name + " " + l.given + "/" + l.asked);
    appendHistory_(t, i, stamp_(who.name, "Supplied" + (short.length ? " (less than asked: " + short.join(", ") + ")" : "")));
  } finally {
    lock.releaseLock();
  }
}

// Bar / kitchen: counts what really arrived. lines: [{ id, qty }]
function receiveRequest_(data, who) {
  const mails = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = reqTable_();
    const i = findReq_(t, data.id);
    const r = reqObj_(t, i);
    if (reqDept_({ dept: r.dept }, who) !== r.dept) throw new Error("NOT_ALLOWED");
    if (r.status !== "Supplied") throw new Error("REQ_STATE");
    const got = {};
    (Array.isArray(data.lines) ? data.lines : []).forEach(l => { got[String(l.id || "x:" + l.name)] = Math.max(0, qty3_(l.qty)); });
    r.lines.forEach(l => { const k = l.id || "x:" + l.name; l.got = got[k] !== undefined ? got[k] : l.given; });
    moveStock_(r.lines.filter(l => l.id).map(l => ({ id: l.id, qty: l.got })), +1, "From store", r.id, who.name, false, "shelf");
    const diff = r.lines.filter(l => Math.abs(l.got - l.given) > 1e-9).map(l => l.name + ": given " + l.given + ", arrived " + l.got);
    setCells_(t, i, { Status: "Received", Lines: JSON.stringify(r.lines), "Received by": who.name, "Received at": new Date(), Difference: diff.join("; ") });
    appendHistory_(t, i, stamp_(who.name, "Received" + (diff.length ? " (difference: " + diff.join("; ") + ")" : "")));
    // less or more than the store sent: in Count differences, and the admin, the manager and finance are told
    const stock = {};
    listStock_().forEach(x => { stock[x.id] = x; });
    r.lines.filter(l => Math.abs(l.got - l.given) > 1e-9).forEach(l => {
      const s = stock[l.id], d = Math.round((l.got - l.given) * 1000) / 1000;
      const v = { ID: "C" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(), Time: new Date(), By: who.name, Role: who.role, Place: r.dept,
        "Item ID": l.id || "", Item: text_(l.name), Unit: text_(l.unit || ""), System: l.given, Counted: l.got, Difference: d,
        Value: s && s.buyPrice !== "" ? round2_(d * s.buyPrice) : "", Kind: "Delivery" };
      countRow_(v); mails.push(v);
    });
  } finally {
    lock.releaseLock();
  }
  mails.forEach(countMail_);
}

// The requester takes it back, or the inventory person refuses it (with a reason), before anything is handed over
function cancelRequest_(data, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = reqTable_();
    const i = findReq_(t, data.id);
    const r = reqObj_(t, i);
    if (r.status !== "Requested") throw new Error("REQ_STATE");
    const store = ["admin", "inventory"].indexOf(who.role) >= 0;
    if (!store && ROLE_DEPT[who.role] !== r.dept) throw new Error("NOT_ALLOWED");
    setCells_(t, i, { Status: "Cancelled" });
    appendHistory_(t, i, stamp_(who.name, (store && ROLE_DEPT[who.role] !== r.dept ? "Refused by the store" : "Cancelled") +
      (data.reason ? ": " + String(data.reason).slice(0, 200) : "")));
  } finally {
    lock.releaseLock();
  }
}


/* ======================================================================
 * Offers (on the house): the waiter marks a dish as offered by the owner, with who offers it and to whom.
 * It is not billed. Each offer is a row in "Offers" and starts as "Not approved yet". The owner sees them (with a sound
 * when a new one comes) and approves or refuses each one when they get to it; the waiter sees the status on their screen.
 * ==================================================================== */
const OFFER_SHEET = "Offers";
// The owner approves when they get to it; until then the waiter sees "Not approved yet"
const OFFER_WAITING = "Not approved yet";
const OFFER_HEADERS = ["ID", "Time", "Status", "Ticket", "Table", "Waiter", "Item", "Qty", "Value", "Offered by", "Offered to", "Checked by", "Checked at", "Note"];

// Who can offer: the owner accounts (and the admin)
function offerers_() {
  const names = publicStaff_().filter(s => s.active && (s.role === "owner" || s.role === "admin")).map(s => s.name);
  return names.length ? names : ["Owner"];
}
function saveOffers_(code, table, waiter, lines) {
  const sheet = sheet_(OFFER_SHEET, OFFER_HEADERS);
  const now = new Date();
  const rows = lines.map(l => {
    const v = { ID: l.offerId, Time: now, Status: OFFER_WAITING, Ticket: code, Table: "'" + table,
      Waiter: waiter, Item: text_(lineText_(l).replace(" (offer)", "")), Qty: l.qty, Value: l.value, "Offered by": text_(l.free.by), "Offered to": text_(l.free.to) };
    return OFFER_HEADERS.map(h => (v[h] === undefined ? "" : v[h]));
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, OFFER_HEADERS.length).setValues(rows);
}
function offerTable_() {
  const sheet = sheet_(OFFER_SHEET, OFFER_HEADERS);
  const t = readTable_(OFFER_SHEET);
  return { sheet: sheet, headers: t.headers, rows: t.rows };
}
function cancelOffers_(code) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(OFFER_SHEET);
  if (!sh || sh.getLastRow() < 2) return;
  const t = offerTable_();
  t.rows.forEach((r, i) => { if (String(r[t.headers.indexOf("Ticket")]) === code) setCells_(t, i, { Status: "Cancelled" }); });
}
function listOffers_(daysWanted) {
  const days = Math.min(400, Math.max(1, Number(daysWanted) || 30));
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(OFFER_SHEET);
  if (!sh || sh.getLastRow() < 2) return { offers: [], days: days };
  const t = offerTable_();
  const tz = Session.getScriptTimeZone();
  const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - (days - 1));
  const out = [];
  for (let i = t.rows.length - 1; i >= 0; i--) {
    const r = t.rows[i], h = n => r[t.headers.indexOf(n)];
    const time = h("Time");
    if (time instanceof Date && time < since && String(h("Status")) !== OFFER_WAITING) continue; // waiting ones always show
    const str = v => String(v == null ? "" : v).replace(/^'/, "");
    out.push({ id: str(h("ID")), time: time instanceof Date ? Utilities.formatDate(time, tz, "yyyy-MM-dd HH:mm") : str(time), status: str(h("Status")),
      ticket: str(h("Ticket")), table: str(h("Table")), waiter: str(h("Waiter")), item: str(h("Item")), qty: Number(h("Qty")) || 0,
      value: Number(h("Value")) || 0, by: str(h("Offered by")), to: str(h("Offered to")), checkedBy: str(h("Checked by")), note: str(h("Note")) });
  }
  return { offers: out, days: days };
}
// The owner (or admin): Approved, or Refused (with a note). The bill is not changed; the admin follows it up.
function checkOffer_(data, who) {
  if (["owner", "admin"].indexOf(who.role) < 0) throw new Error("NOT_ALLOWED");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = offerTable_();
    const i = t.rows.findIndex(r => String(r[0]) === String(data.id));
    if (i < 0) throw new Error("NOT_FOUND");
    if (String(t.rows[i][t.headers.indexOf("Status")]) === "Cancelled") throw new Error("CANCELLED");
    setCells_(t, i, { Status: data.ok ? "Approved" : "Refused", "Checked by": who.name, "Checked at": new Date(), Note: String(data.note || "").trim().slice(0, 200) });
  } finally {
    lock.releaseLock();
  }
}

// { offer id: status } for the offers on these tickets (shown next to the dish on the floor screens)
function offerStatus_(tickets) {
  const ids = {};
  tickets.forEach(t => (t.items || []).forEach(l => { if (l.offerId) ids[l.offerId] = 1; }));
  if (!Object.keys(ids).length) return {};
  const t = offerTable_(), out = {};
  for (let i = t.rows.length - 1; i >= 0; i--) {
    const id = String(t.rows[i][0]);
    if (ids[id]) out[id] = String(t.rows[i][t.headers.indexOf("Status")]);
  }
  return out;
}


/* ======================================================================
 * Breakages: the barista, the kitchen, the waiters (and the butcher) report what was broken, spilled or spoiled.
 * A stock item is taken off the shelf at once (Stock moves: "Broken"); something that is not in the stock
 * (a glass, a plate) is only written down. The owner, the general manager (without the value) and the admin
 * see every report; the others see their own.
 * ==================================================================== */
const BREAK_SHEET = "Breakages";
const BREAK_HEADERS = ["ID", "Time", "By", "Role", "Store", "Item ID", "Item", "Qty", "Unit", "Reason", "Note", "Value"];
const BREAK_REASONS = ["Broken", "Spilled", "Spoiled", "Expired", "Other"];
const BREAK_SEES_ALL = ["admin", "owner", "manager"];

function reportBreak_(data, who) {
  const qty = Math.round(Number(data.qty) * 1000) / 1000;
  if (!(qty > 0) || qty > 1000) throw new Error("BREAK_QTY");
  const reason = BREAK_REASONS.indexOf(data.reason) >= 0 ? data.reason : "Broken";
  const note = safe_(String(data.note || "").trim().slice(0, 200));
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const v = { ID: "K" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(), Time: new Date(), By: who.name, Role: who.role,
      Qty: qty, Reason: reason, Note: note };
    if (String(data.id || "").indexOf("m:") === 0) {
      // a dish or a drink of the menu: what one serving takes from the stock comes off the shelf
      const dish = readMenu_(false).items.find(it => "m:" + it.id === String(data.id));
      if (!dish) throw new Error("BREAK_ITEM");
      const st = ROLE_STATION[who.role];
      if (st && who.role !== "waiter" && dish.station !== st) throw new Error("WRONG_DEPT");
      const stock = {};
      listStock_().forEach(x => { stock[x.id] = x; });
      const lines = (dish.recipe || []).filter(r => stock[r.id]).map(r => ({ id: r.id, qty: Math.round(r.qty * qty * 1000) / 1000 }));
      const priced = lines.filter(l => stock[l.id].buyPrice !== "");
      Object.assign(v, { Store: dish.station || "", "Item ID": "m:" + dish.id, Item: text_(dish.nameEn || dish.nameAm), Unit: dish.byKg ? "kg" : "",
        Value: priced.length ? round2_(priced.reduce((a, l) => a + stock[l.id].buyPrice * l.qty, 0)) : "" });
      moveStock_(lines, -1, "Broken", v.ID, who.name);
    } else if (data.id) {
      const it = listStock_().find(x => x.id === String(data.id) && x.active);
      if (!it) throw new Error("BREAK_ITEM");
      const dept = ROLE_DEPT[who.role];
      if (dept && it.store !== dept) throw new Error("WRONG_DEPT");
      Object.assign(v, { Store: it.store, "Item ID": it.id, Item: text_(it.name), Unit: text_(it.unit),
        Value: it.buyPrice === "" ? "" : round2_(it.buyPrice * qty) });
      moveStock_([{ id: it.id, qty: qty }], -1, "Broken", v.ID, who.name);
    } else {
      const name = safe_(String(data.other || "").trim().slice(0, 80));
      if (!name) throw new Error("BREAK_ITEM");
      Object.assign(v, { Store: ROLE_DEPT[who.role] || "", Item: text_(name) });
    }
    sheet_(BREAK_SHEET, BREAK_HEADERS).appendRow(BREAK_HEADERS.map(h => (v[h] === undefined ? "" : v[h])));
  } finally {
    lock.releaseLock();
  }
}

function listBreaks_(daysWanted, who) {
  const days = Math.min(400, Math.max(1, Number(daysWanted) || 7));
  const all = BREAK_SEES_ALL.indexOf(who.role) >= 0;
  const dept = ROLE_DEPT[who.role];
  // What can be reported: the dishes and drinks the general manager put on the menu (their own station's; waiters: all)
  const st = who.role === "waiter" ? "" : ROLE_STATION[who.role] || "";
  const items = all && who.role !== "admin" ? [] : readMenu_(false).items.filter(it => it.id && (!st || it.station === st))
    .map(it => ({ id: "m:" + it.id, name: it.nameEn || it.nameAm, am: it.nameAm, unit: it.byKg ? "kg" : "", store: it.station || "kitchen", stock: (it.recipe || []).length > 0 }));
  const out = [];
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BREAK_SHEET);
  if (sh && sh.getLastRow() >= 2) {
    const t = readTable_(BREAK_SHEET), h = t.headers, tz = Session.getScriptTimeZone();
    const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - (days - 1));
    for (let i = t.rows.length - 1; i >= 0 && out.length < 2000; i--) {
      const r = t.rows[i], g = n => r[h.indexOf(n)], str = n => String(g(n) == null ? "" : g(n)).replace(/^'/, "");
      const time = g("Time");
      if (time instanceof Date && time < since) break;
      if (!all && str("By") !== who.name) continue;
      out.push({ id: str("ID"), time: time instanceof Date ? Utilities.formatDate(time, tz, "yyyy-MM-dd HH:mm") : str("Time"), by: str("By"), role: str("Role"),
        store: str("Store"), item: str("Item"), stock: !!str("Item ID"), qty: Number(g("Qty")) || 0, unit: str("Unit"), reason: str("Reason"), note: str("Note"),
        value: !all ? undefined : g("Value") === "" ? null : Number(g("Value")) || 0 });
    }
  }
  return { breaks: out, items: items, reasons: BREAK_REASONS, days: days };
}


/* ======================================================================
 * Dishes (general manager and admin): add a dish to the menu, or change one, with what one serving takes from the
 * stock (its raw materials). It shows at once on the waiters' list, goes to the bar or the kitchen (or the butcher),
 * and its raw materials come off the shelf with every sale; when a shelf gets low, the store gets a request by itself.
 * The manager does not see prices: for a dish that has one, an empty price keeps it.
 * ==================================================================== */
const CAT_STATION_ = { bar: "bar", meat: "kitchen", vegetarian: "kitchen", vegan: "kitchen" };

function listDishes_() {
  const menu = readMenu_(false);
  const stock = listStock_().filter(s => s.active);
  return {
    dishes: menu.items.map(it => ({ id: it.id, cat: it.cat, en: it.nameEn, am: it.nameAm, descEn: it.descEn, descAm: it.descAm, price: it.price,
      hasPrice: it.price !== "", station: it.cook ? COOKED_ : it.station, byKg: it.byKg, meat: it.meat, show: it.show, order: it.order, recipe: it.recipe })),
    stock: stock.map(s => ({ id: s.id, name: s.name, unit: s.unit, store: s.store, inStock: s.inStock, lowAt: s.lowAt })),
    categories: MENU_CATEGORIES, stations: STATIONS,
  };
}

function saveDish_(data, who) {
  const str = (v, n) => safe_(String(v == null ? "" : v).trim().slice(0, n));
  const cat = MENU_CATEGORIES.indexOf(data.cat) >= 0 ? data.cat : "";
  if (!cat) throw new Error("DISH_CAT");
  const nameEn = str(data.en, 120), nameAm = str(data.am, 120);
  if (!nameEn && !nameAm) throw new Error("DISH_NAME");
  const cook = data.station === COOKED_;
  const station = cook ? "butcher" : STATIONS.indexOf(data.station) >= 0 ? data.station : CAT_STATION_[cat];
  const menu = readMenu_(false);
  const old = data.id ? menu.items.find(it => it.id === String(data.id)) : null;
  if (data.id && !old) throw new Error("NOT_FOUND");
  const name = (nameEn || nameAm).toLowerCase();
  if (menu.items.some(it => it !== old && String(it.nameEn || it.nameAm).toLowerCase() === name)) throw new Error("DISH_SAME");
  let price = data.price === "" || data.price == null ? (old ? old.price : "") : Math.max(0, Math.round(Number(data.price)));
  if (price === "" || isNaN(price)) throw new Error("DISH_PRICE");

  // Raw materials: existing stock items, or a new one made here (in the stock of the bar or of the kitchen)
  const store = station === "bar" ? "bar" : "kitchen";
  const recipe = [];
  (Array.isArray(data.recipe) ? data.recipe : []).slice(0, 20).forEach(l => {
    const qty = Math.round(Number(l.qty) * 1000) / 1000;
    if (!(qty > 0)) throw new Error("DISH_QTY");
    let id = String(l.id || "");
    if (!id && l.newName) {
      const nn = str(l.newName, 80);
      const found = listStock_().find(s => s.name.toLowerCase() === nn.toLowerCase());
      if (found) id = found.id;
      else {
        saveStockItem_({ name: nn, unit: str(l.unit, 20), store: store }, who);
        id = listStock_().find(s => s.name.toLowerCase() === nn.toLowerCase()).id;
      }
    }
    if (!listStock_().some(s => s.id === id)) throw new Error("DISH_STOCK");
    const same = recipe.find(r => r.id === id);
    if (same) same.qty = Math.round((same.qty + qty) * 1000) / 1000; else recipe.push({ id: id, qty: qty });
  });

  const it = old || { id: "d" + Utilities.getUuid().replace(/-/g, "").slice(0, 8), descEn: "", descAm: "", tag: "", photo: "" };
  Object.assign(it, {
    cat: cat, nameEn: nameEn, nameAm: nameAm, price: price, station: station, cook: cook, byKg: !!data.byKg,
    meat: MEATS.indexOf(data.meat) >= 0 ? data.meat : "", show: data.show !== false, order: !!data.order && !data.byKg, recipe: recipe,
  });
  if (data.descEn != null) it.descEn = str(data.descEn, 1000);
  if (data.descAm != null) it.descAm = str(data.descAm, 1000);
  if (!old) menu.items.push(it);
  saveMenu_({ items: menu.items, covers: menu.covers });
  return it.id;
}


/* ======================================================================
 * Reports (owner, general manager, admin): a few essential numbers per page, compared with the period before,
 * one chart per page and what needs attention. Pages: today, money (not for the manager), restaurant, rooms,
 * stock, team, guests. One call gives all pages for the period (1, 7 or 30 days).
 * ==================================================================== */
function noPriceWarn_() {
  const n = noPriceDishes_().length;
  return n ? [{ level: "warn", dept: "waiters", t: "{n} dishes have no price yet, so waiters can't order them. Write the prices on Dishes.", v: { n: n } }] : [];
}
function report_(daysWanted, who) {
  const days = [1, 7, 30].indexOf(Number(daysWanted)) >= 0 ? Number(daysWanted) : 7;
  const money = who.role !== "manager";
  const tz = Session.getScriptTimeZone();
  const todayKey = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  const both = dayKeys_(days * 2), keys = both.slice(days), prev = both.slice(0, days);
  const change = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
  const tile = (label, value, opt) => Object.assign({ label: label, v: value }, opt || {});
  const sum = (a, f) => a.reduce((n, x) => n + (f(x) || 0), 0);

  const k = kpis_(days);
  const ins = insights_(days, who, k);
  const todoOf = key => { const d = ins.depts.filter(x => x.key === key)[0]; return d ? d.todo : []; };
  const fNow = floorStats_(keys), fPrev = floorStats_(prev);
  const rNow = roomStats_(keys), rPrev = roomStats_(prev);
  const foodNow = foodStats_(keys), foodPrev = foodStats_(prev);
  const live = listTable_().tickets.filter(t => t.Status === "Open");
  const stock = listStock_().filter(s => s.active);
  const low = stock.filter(s => s.lowAt !== "" && s.inStock <= s.lowAt);
  const staff = publicStaff_();
  const pages = {};

  // ---- Today (always today, whatever the period) ----
  {
    const fT = floorStats_([todayKey]), rT = roomStats_([todayKey]), foodT = foodStats_([todayKey]);
    const tonight = rT.perDay[0] || { occupied: 0, inService: 0 };
    const away = awayOn_(leaveRows_(), todayKey);
    const warn = [];
    ins.depts.forEach(d => d.todo.forEach(t => { if (t.level === "warn") warn.push(Object.assign({ dept: d.key }, t)); }));
    pages.today = {
      tiles: [
        money ? tile("Sales today", round2_(fT.main + fT.butcher + rT.value + foodT.value), { unit: "ETB" }) : tile("Rounds today", fT.tickets),
        tile("Open tables now", Object.keys(live.reduce((o, t) => { o[t.Table] = 1; return o; }, {})).length),
        tile("Rooms taken tonight", tonight.occupied, { of: tonight.inService }),
        tile("Staff away today", away.length),
      ],
      attention: noPriceWarn_().concat(warn).slice(0, 6),
    };
  }

  // ---- Money ----
  if (money) {
    const total = d => d.main + d.butcher;
    const now = { rest: fNow.main + fNow.butcher, rooms: rNow.value, food: foodNow.value };
    const before = { rest: fPrev.main + fPrev.butcher, rooms: rPrev.value, food: foodPrev.value };
    const all = now.rest + now.rooms + now.food, allBefore = before.rest + before.rooms + before.food;
    const due = sum(live, t => (+t["Main total"] || 0) - (+t["Main paid"] || 0) + (+t["Butcher total"] || 0) - (+t["Butcher paid"] || 0));
    pages.money = {
      tiles: [
        tile("Income", round2_(all), { unit: "ETB", change: change(all, allBefore) }),
        tile("Restaurant & bar", round2_(now.rest), { unit: "ETB", change: change(now.rest, before.rest) }),
        tile("Rooms", round2_(now.rooms), { unit: "ETB", change: change(now.rooms, before.rooms) }),
        tile("Online food orders", round2_(now.food), { unit: "ETB", change: change(now.food, before.food) }),
      ],
      chart: { title: "Income per day", unit: "ETB", points: keys.map((d, i) => ({ day: d, v: round2_(total(fNow.perDay[i]) + (rNow.perDay[i] || {}).value + (foodNow.perDay[i] || {}).value) })) },
      list: { title: "How guests paid (restaurant)", rows: fNow.byMethod.slice(0, 5).map(p => ({ label: p[0], v: round2_(p[1]), unit: "ETB" })) },
      attention: due > 0 ? [{ level: "info", t: "ETB {a} is waiting to be paid on open tables.", v: { a: round2_(due) } }] : [],
    };
  }

  // ---- Restaurant & bar ----
  {
    const st = key => k.stations.filter(s => s.station === key)[0] || {};
    pages.restaurant = {
      tiles: [
        tile("Rounds served", fNow.tickets, { change: change(fNow.tickets, fPrev.tickets) }),
        tile("Order to served", k.tiles.avgServe, { unit: "min", lowIsGood: true }),
        tile("Kitchen on time", st("kitchen").onTime, { unit: "%" }),
        tile("Bar on time", st("bar").onTime, { unit: "%" }),
      ],
      chart: money ? { title: "Restaurant sales per day", unit: "ETB", points: keys.map((d, i) => ({ day: d, v: round2_(fNow.perDay[i].main + fNow.perDay[i].butcher) })) } : null,
      list: { title: "Most ordered", rows: fNow.topItems.slice(0, 5).map(p => ({ label: p[0], v: p[1] })) },
      attention: [].concat(noPriceWarn_(), todoOf("waiters"), todoOf("kitchen"), todoOf("bar"), todoOf("butcher"), todoOf("cashiers")).slice(0, 6),
    };
  }

  // ---- Rooms ----
  pages.rooms = {
    tiles: [
      tile("Occupancy", rNow.occupancy, { unit: "%", change: change(rNow.occupancy, rPrev.occupancy) }),
      tile("Bookings", rNow.bookings, { change: change(rNow.bookings, rPrev.bookings) }),
      tile("Room nights", rNow.roomNights, { change: change(rNow.roomNights, rPrev.roomNights) }),
      money ? tile("Room income", round2_(rNow.value), { unit: "ETB", change: change(rNow.value, rPrev.value) }) : tile("Guests checked in", k.tiles.checkins),
    ],
    chart: { title: "Rooms taken per day", unit: "%", points: rNow.perDay.map(d => ({ day: d.day, v: d.pct })) },
    list: { title: "Where bookings come from", rows: rNow.bySource.slice(0, 5).map(p => ({ label: p[0], v: p[1] })) },
    attention: todoOf("rooms"),
  };

  // ---- Stock ----
  {
    const br = listBreaks_(days, { role: "owner", name: "" }).breaks;
    let open = 0;
    try { const t = reqTable_(); t.rows.forEach((r, i) => { const q = reqObj_(t, i); if (q.status === "Requested" || q.status === "Supplied") open++; }); } catch (err) {}
    const missing = sum(k.stock, c => c.missing);
    const items = {};
    br.forEach(b => { items[b.item] = (items[b.item] || 0) + b.qty; });
    pages.stock = {
      tiles: [
        tile("Low on the shelf", low.length, { lowIsGood: true }),
        tile("Requests to the store", open),
        money ? tile("Breakages", round2_(sum(br, b => b.value)), { unit: "ETB", sub: br.length }) : tile("Breakages", br.length),
        tile("Missing at counts", missing, { lowIsGood: true }),
      ],
      list: { title: "Low on the shelf", rows: low.slice(0, 8).map(s => ({ label: s.name, v: s.inStock, unit: s.unit, warn: +s.lowAt || 0 })) },
      list2: { title: "Broken or spoiled", rows: Object.keys(items).sort((a, b) => items[b] - items[a]).slice(0, 5).map(n => ({ label: n, v: items[n] })) },
      attention: todoOf("stock"),
    };
  }

  // ---- Team ----
  {
    const active = staff.filter(s => s.active && s.role !== "admin");
    const served = k.waiters.filter(w => w.avgServe != null);
    pages.team = {
      tiles: [
        tile("Staff", active.length),
        tile("Away today", awayOn_(leaveRows_(), todayKey).length),
        tile("Waiting for approval", staff.filter(s => s.pending).length),
        tile("Busiest waiter", k.waiters.length ? k.waiters[0].name : "–", { sub: k.waiters.length ? k.waiters[0].rounds : null }),
      ],
      list: { title: "Waiters: rounds (minutes to serve)", rows: k.waiters.slice(0, 8).map(w => ({ label: w.name, v: w.rounds, note: w.avgServe == null ? "" : w.avgServe + " min" })) },
      attention: todoOf("team"),
    };
    void served;
  }

  // ---- Guests ----
  {
    const d = dashboard_(days);
    const reviews = listReviews_();
    const inPeriod = reviews.filter(r => r.date >= keys[0]);
    const shown = reviews.filter(r => r.status === "Published");
    const avg = shown.length ? Math.round((sum(shown, r => r.rating) / shown.length) * 10) / 10 : null;
    const waiting = reviews.filter(r => r.status !== "Published" && r.status !== "Hidden").length;
    const att = [];
    if (waiting) att.push({ level: "warn", t: "{n} guest reviews are waiting to be checked.", v: { n: waiting } });
    inPeriod.filter(r => r.rating && r.rating <= 2).slice(0, 3).forEach(r => att.push({ level: "warn", t: "{name} gave {r} stars: “{text}”", v: { name: r.name, r: r.rating, text: r.text.slice(0, 120) } }));
    if (foodNow.orders >= 5 && foodNow.rejected / foodNow.orders > 0.1) att.push({ level: "warn", t: "{n} of {o} online orders were rejected.", v: { n: foodNow.rejected, o: foodNow.orders } });
    pages.guests = {
      tiles: [
        tile("Website visitors", d.visits.visitors),
        tile("Guest rating", avg, { unit: "★", sub: shown.length }),
        tile("New reviews", inPeriod.length),
        tile("Online food orders", foodNow.orders, { change: change(foodNow.orders, foodPrev.orders) }),
      ],
      chart: { title: "Website visitors per day", unit: "", points: d.visits.perDay.map(p => ({ day: p.day, v: p.visitors })) },
      list: { title: "Latest reviews", rows: inPeriod.slice(0, 4).map(r => ({ label: r.name + " · " + "★".repeat(r.rating), note: r.text.slice(0, 90) })) },
      attention: att,
    };
  }
  return { days: days, money: money, pages: pages };
}


/* ======================================================================
 * Other expenses (admin): rent, electricity, repairs… One row each in the "Expenses" sheet.
 * ==================================================================== */
const EXPENSE_SHEET = "Expenses";
const EXPENSE_HEADERS = ["ID", "Day", "Category", "Amount", "Note", "By", "Time"];
const EXPENSE_CATS = ["Rent", "Electricity", "Water", "Gas & fuel", "Internet & phone", "Repairs", "Equipment", "Cleaning & supplies", "Transport", "Marketing",
  "Insurance", "Bank charges", "Licenses & fees", "Taxes & fees", "Loan repayment", "Other"];
const monthOf_ = m => (/^\d{4}-\d{2}$/.test(String(m || "")) ? String(m) : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM"));
const rowsOf_ = name => {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const t = readTable_(name), h = t.headers;
  return t.rows.map((r, i) => ({ row: i + 2, get: n => { const v = r[h.indexOf(n)]; return v == null ? "" : v; },
    str: n => String(r[h.indexOf(n)] == null ? "" : r[h.indexOf(n)]).replace(/^'/, "") }));
};
const dayText_ = v => (v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd") : String(v).replace(/^'/, "").slice(0, 10));
function listExpenses_(month) {
  const m = monthOf_(month);
  return { month: m, categories: EXPENSE_CATS, rows: rowsOf_(EXPENSE_SHEET).filter(r => r.str("ID") && dayText_(r.get("Day")).slice(0, 7) === m)
    .map(r => ({ id: r.str("ID"), day: dayText_(r.get("Day")), category: r.str("Category"), amount: Number(r.get("Amount")) || 0, note: r.str("Note"), by: r.str("By") }))
    .sort((a, b) => b.day.localeCompare(a.day)) };
}
function saveExpense_(data, who) {
  const amount = Number(String(data.amount || "").replace(/[, ]/g, ""));
  if (!(amount > 0) || amount > 100000000) throw new Error("EXPENSE_AMOUNT");
  const cat = EXPENSE_CATS.indexOf(data.category) >= 0 ? data.category : "";
  if (!cat) throw new Error("EXPENSE_CAT");
  const day = dayOf_(data.day);
  sheet_(EXPENSE_SHEET, EXPENSE_HEADERS).appendRow(["E" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(), "'" + day, cat, round2_(amount),
    text_(safe_(String(data.note || "").trim().slice(0, 200))), who.name, new Date()]);
}
function deleteExpense_(data) {
  const r = rowsOf_(EXPENSE_SHEET).filter(x => x.str("ID") === String(data.id))[0];
  if (!r) throw new Error("No such expense");
  SpreadsheetApp.getActiveSpreadsheet().getSheetByName(EXPENSE_SHEET).deleteRow(r.row);
}

/* ======================================================================
 * Profit & pay (owner, admin): one month. Income = restaurant & bar + rooms + online food.
 * Expenses = salaries (what is owed for the month) + goods bought (deliveries, at the price paid) + other expenses.
 * Broken and missing stock is shown for information: it was already paid for in the purchases.
 * ==================================================================== */
function payroll_(m) {
  const [y, mo] = m.split("-").map(Number), days = new Date(y, mo, 0).getDate();
  const first = m + "-01", last = m + "-" + String(days).padStart(2, "0");
  const roles = customRoles_();
  return staffList_().filter(s => !s.pending && s.role !== "admin" && (s.salary || 0) > 0).map(s => {
    const from = s.hired && s.hired > first ? s.hired : first;
    const to = s.archived && s.archivedAt && s.archivedAt < last ? s.archivedAt : last;
    if (from > last || to < first || to < from) return null;
    const n = Math.round((new Date(to + "T12:00:00") - new Date(from + "T12:00:00")) / 864e5) + 1;
    const c = s.custom ? roles.filter(r => r.key === s.custom)[0] : null;
    return { user: s.user, name: s.name, role: s.role, title: c ? c.name : "", salary: s.salary, days: n, monthDays: days, pay: round2_(s.salary * n / days),
      from: from === first ? "" : from, to: to === last ? "" : to };
  }).filter(Boolean).sort((a, b) => b.pay - a.pay);
}
function monthKeys_(m) {
  const [y, mo] = m.split("-").map(Number), n = new Date(y, mo, 0).getDate(), keys = [];
  for (let d = 1; d <= n; d++) keys.push(m + "-" + String(d).padStart(2, "0"));
  return keys;
}
function monthMoney_(m, purchases, expenses, meat, bulk) {
  const keys = monthKeys_(m), f = floorStats_(keys), r = roomStats_(keys), food = foodStats_(keys);
  const inMonth = x => x.day.slice(0, 7) === m;
  const income = { restaurant: round2_(f.main + f.butcher), rooms: round2_(r.value), food: round2_(food.value),
    bulk: round2_((bulk || []).filter(inMonth).reduce((n, s) => n + s.subtotal, 0)) };
  income.total = round2_(income.restaurant + income.rooms + income.food + income.bulk);
  const pay = payroll_(m);
  const bought = purchases.filter(inMonth), other = expenses.filter(inMonth), animals = (meat || []).filter(inMonth);
  const exp = { salaries: round2_(pay.reduce((n, p) => n + p.pay, 0)), purchases: round2_(bought.reduce((n, p) => n + p.total, 0)),
    meat: round2_(animals.reduce((n, a) => n + a.total, 0)), other: round2_(other.reduce((n, e) => n + e.amount, 0)) };
  exp.total = round2_(exp.salaries + exp.purchases + exp.meat + exp.other);
  return { month: m, income: income, expenses: exp, profit: round2_(income.total - exp.total), payroll: pay, bought: bought, other: other, animals: animals };
}
function profit_(month) {
  const m = monthOf_(month);
  const purchases = rowsOf_(PURCHASE_SHEET).map(r => ({ day: dayText_(r.get("Day") || r.get("Time")), item: r.str("Item"), unit: r.str("Unit"),
    qty: Number(r.get("Qty")) || 0, total: Number(r.get("Total")) || 0 }));
  const expenses = rowsOf_(EXPENSE_SHEET).filter(r => r.str("ID")).map(r => ({ day: dayText_(r.get("Day")), category: r.str("Category"), amount: Number(r.get("Amount")) || 0 }));
  const allBulk = bulkRows_(), meat = meatRows_();
  const bulk = allBulk.filter(s => s.status === "Paid").map(s => Object.assign({}, s, { day: s.paidDay || s.day }));
  const owed = round2_(allBulk.filter(s => s.status === "Unpaid").reduce((n, s) => n + s.total, 0));
  const now = monthMoney_(m, purchases, expenses, meat, bulk);
  // goods bought, by item; other expenses, by category
  const items = {}, cats = {};
  now.bought.forEach(p => { items[p.item] = items[p.item] || { item: p.item, unit: p.unit, qty: 0, total: 0 }; items[p.item].qty += p.qty; items[p.item].total = round2_(items[p.item].total + p.total); });
  now.other.forEach(e => { cats[e.category] = round2_((cats[e.category] || 0) + e.amount); });
  // losses for information: breakages and missing stock at buying price, this month
  const keys = monthKeys_(m), lost = rowsOf_(BREAK_SHEET).filter(r => keys.indexOf(dayText_(r.get("Time"))) >= 0).reduce((n, r) => n + (Number(r.get("Value")) || 0), 0);
  // the six months up to this one
  const [y, mo] = m.split("-").map(Number), history = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(y, mo - 1 - i, 1), k = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    const x = i === 0 ? now : monthMoney_(k, purchases, expenses, meat, bulk);
    history.push({ month: k, income: x.income.total, expenses: x.expenses.total, profit: x.profit });
  }
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM");
  return { month: m, current: m === today, income: now.income, expenses: now.expenses, profit: now.profit, payroll: now.payroll,
    bought: Object.keys(items).map(k => items[k]).sort((a, b) => b.total - a.total).slice(0, 10),
    other: Object.keys(cats).map(k => ({ category: k, amount: cats[k] })).sort((a, b) => b.amount - a.amount),
    lost: round2_(lost), history: history, animals: meatSummary_(now.animals), owed: owed };
}

/* ======================================================================
 * Meat bought (owner, admin): the animals bought for the butcher and the kitchen — ox, goat, lamb.
 * How many, the price of one animal, and the total; counted in the month's expenses.
 * ==================================================================== */
const MEAT_SHEET = "Meat purchases";
const MEAT_HEADERS = ["ID", "Day", "Animal", "Count", "Price each", "Total", "Kg", "Supplier", "Note", "By", "Time"];
const ANIMALS = ["Ox", "Goat", "Lamb"];
function meatRows_() {
  return rowsOf_(MEAT_SHEET).filter(r => r.str("ID")).map(r => ({ id: r.str("ID"), day: dayText_(r.get("Day")), animal: r.str("Animal"),
    count: Number(r.get("Count")) || 0, price: Number(r.get("Price each")) || 0, total: Number(r.get("Total")) || 0, kg: Number(r.get("Kg")) || "",
    supplier: r.str("Supplier"), note: r.str("Note"), by: r.str("By") }));
}
function meatSummary_(rows) {
  return ANIMALS.map(a => {
    const l = rows.filter(r => r.animal === a);
    return { animal: a, count: l.reduce((n, r) => n + r.count, 0), total: round2_(l.reduce((n, r) => n + r.total, 0)) };
  });
}
function listMeatBuys_(month) {
  const m = monthOf_(month), rows = meatRows_().filter(r => r.day.slice(0, 7) === m).sort((a, b) => b.day.localeCompare(a.day));
  return { month: m, animals: ANIMALS, rows: rows, summary: meatSummary_(rows), total: round2_(rows.reduce((n, r) => n + r.total, 0)), ordered: orderedAhead_() };
}
function saveMeatBuy_(data, who) {
  const animal = ANIMALS.indexOf(data.animal) >= 0 ? data.animal : "";
  if (!animal) throw new Error("MEAT_ANIMAL");
  const count = Math.round(Number(data.count) || 0), price = Number(String(data.price || "").replace(/[, ]/g, ""));
  if (!(count > 0) || count > 1000) throw new Error("MEAT_COUNT");
  if (!(price > 0) || price > 10000000) throw new Error("MEAT_PRICE");
  const kg = Number(data.kg) > 0 ? round2_(Math.min(100000, Number(data.kg))) : "";
  const clip = (v, n) => text_(safe_(String(v || "").trim().slice(0, n)));
  sheet_(MEAT_SHEET, MEAT_HEADERS).appendRow(["M" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(), "'" + dayOf_(data.day), animal, count,
    round2_(price), round2_(count * price), kg, clip(data.supplier, 80), clip(data.note, 200), who.name, new Date()]);
}
function deleteMeatBuy_(data) {
  const r = rowsOf_(MEAT_SHEET).filter(x => x.str("ID") === String(data.id))[0];
  if (!r) throw new Error("No such purchase");
  SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MEAT_SHEET).deleteRow(r.row);
}

/* ======================================================================
 * Bulk meat sales (butcher cashier, admin): meat supply customers buy whole sheep, whole goats or parts of an ox.
 * The price is written at each sale (it changes with the market); VAT 15% is added like on the table bills.
 * ==================================================================== */
const BULK_SHEET = "Bulk meat sales";
// Status: Paid (paid at once), Unpaid (a phone order: the customer pays later), Cancelled
const BULK_HEADERS = ["ID", "Time", "Day", "Status", "Customer", "Phone", "Items", "Items data", "Subtotal", "VAT", "Total", "Payment", "Cashier", "Note",
  "Pay by", "Ready on", "Paid day", "Paid at", "Paid by", "Customer ID", "Deliver", "Dispatched at", "Dispatched by", "Weight kg"];
// Deliver: "Now" (handed over at the sale) or "Order" (ordered ahead for the day in "Ready on": the butcher counter
// weighs it on that day and presses Dispatch). Paying is separate: paid at the order, or later.

/* ---------- The meat supply customers (butcher cashier, admin): saved once, chosen at each sale ----------
 * A one-time client is not saved: the sale keeps only the name (or "One-time customer"). */
const CUST_SHEET = "Meat customers";
const CUST_HEADERS = ["ID", "Name", "Phone", "Business", "Address", "TIN", "Notes", "Active", "Added", "By"];
function custRows_() {
  return rowsOf_(CUST_SHEET).filter(r => r.str("ID")).map(r => ({ row: r.row, id: r.str("ID"), name: r.str("Name"), phone: r.str("Phone"),
    business: r.str("Business"), address: r.str("Address"), tin: r.str("TIN"), notes: r.str("Notes"), active: r.str("Active") !== "No" }));
}
function saveMeatCustomer_(data, who) {
  const clip = (v, n) => text_(safe_(String(v == null ? "" : v).trim().slice(0, n)));
  const name = clip(data.name, 80), plainName = String(data.name || "").trim();
  if (!plainName) throw new Error("CUST_NAME");
  const all = custRows_(), id = String(data.id || "");
  if (all.some(c => c.active && c.id !== id && c.name.toLowerCase() === plainName.toLowerCase())) throw new Error("CUST_EXISTS:" + plainName);
  const values = [name, "'" + String(clip(data.phone, 30)).replace(/^'/, ""), clip(data.business, 80), clip(data.address, 160), clip(data.tin, 30), clip(data.notes, 300)];
  const sheet = sheet_(CUST_SHEET, CUST_HEADERS);
  if (id) {
    const c = all.filter(x => x.id === id)[0];
    if (!c) throw new Error("No such customer");
    sheet.getRange(c.row, 2, 1, values.length).setValues([values]);
    return custRows_().filter(x => x.id === id)[0];
  }
  const nid = "C" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase();
  sheet.appendRow(["'" + nid].concat(values, ["Yes", new Date(), who.name]));
  return custRows_().filter(x => x.id === nid)[0];
}
// Taken off the list (their past sales stay)
function deleteMeatCustomer_(data) {
  const c = custRows_().filter(x => x.id === String(data.id))[0];
  if (!c) throw new Error("No such customer");
  sheet_(CUST_SHEET, CUST_HEADERS).getRange(c.row, CUST_HEADERS.indexOf("Active") + 1).setValue("No");
}
const BULK_PRODUCTS = [
  { id: "sheep", en: "Whole sheep", am: "ሙሉ በግ", unit: "animal" },
  { id: "goat", en: "Whole goat", am: "ሙሉ ፍየል", unit: "animal" },
  { id: "ox_front", en: "Ox – front quarter", am: "የበሬ የፊት ሩብ", unit: "kg" },
  { id: "ox_hind", en: "Ox – hind quarter", am: "የበሬ የኋላ ሩብ", unit: "kg" },
  { id: "ox_ribs", en: "Ox – ribs", am: "የበሬ ጎድን", unit: "kg" },
  { id: "ox_fillet", en: "Ox – fillet (lean meat)", am: "የበሬ ቀይ ሥጋ (ፊሌ)", unit: "kg" },
  { id: "ox_other", en: "Ox – other part", am: "የበሬ ሌላ ክፍል", unit: "kg" },
  { id: "ox_whole", en: "Whole ox", am: "ሙሉ በሬ", unit: "animal" },
];
const BULK_CANCEL_MINUTES = 30;
function bulkRows_() {
  return rowsOf_(BULK_SHEET).filter(r => r.str("ID")).map(r => {
    let items = [];
    try { items = JSON.parse(r.str("Items data") || "[]"); } catch (err) {}
    const t = r.get("Time");
    return { id: r.str("ID"), time: t instanceof Date ? Utilities.formatDate(t, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm") : String(t || ""),
      ms: t instanceof Date ? t.getTime() : Date.parse(t) || 0, day: dayText_(r.get("Day")), status: r.str("Status") || "Paid",
      customer: r.str("Customer"), phone: r.str("Phone"), items: items, subtotal: Number(r.get("Subtotal")) || 0, vat: Number(r.get("VAT")) || 0,
      total: Number(r.get("Total")) || 0, payment: r.str("Payment"), cashier: r.str("Cashier"), note: r.str("Note"),
      payBy: r.get("Pay by") ? dayText_(r.get("Pay by")) : "", readyOn: r.get("Ready on") ? dayText_(r.get("Ready on")) : "",
      paidDay: r.get("Paid day") ? dayText_(r.get("Paid day")) : "", paidBy: r.str("Paid by"), customerId: r.str("Customer ID"),
      deliver: r.str("Deliver") === "Order" ? "Order" : "Now", dispatchedAt: r.get("Dispatched at") instanceof Date ? Utilities.formatDate(r.get("Dispatched at"), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm") : r.str("Dispatched at"),
      dispatchedBy: r.str("Dispatched by"), weight: Number(r.get("Weight kg")) || 0, row: r.row };
  });
}
// The butcher counter is shared: every butcher cashier sees the orders still to be paid (whoever took them),
// the sales of the last 7 days, what each customer owes, and the customers seen before (to fill in the name and phone)
function listBulk_(who) {
  const since = Date.now() - 7 * 24 * 3600 * 1000, all = bulkRows_();
  const unpaid = all.filter(s => s.status === "Unpaid").sort((a, b) => (a.payBy || "9").localeCompare(b.payBy || "9") || a.ms - b.ms);
  const rows = all.filter(s => s.status !== "Unpaid" && s.ms > since).sort((a, b) => b.ms - a.ms);
  const owes = {}, key = s => s.customerId || "n:" + s.customer.toLowerCase();
  unpaid.forEach(s => { const k = key(s); owes[k] = owes[k] || { customer: s.customer, phone: s.phone, total: 0, orders: 0 }; owes[k].total = round2_(owes[k].total + s.total); owes[k].orders++; });
  // the saved customers, with what they owe and what they bought (paid sales)
  const customers = custRows_().filter(c => c.active).map(c => {
    const mine = all.filter(s => s.customerId === c.id && s.status !== "Cancelled");
    return { id: c.id, name: c.name, phone: c.phone, business: c.business, address: c.address, tin: c.tin, notes: c.notes,
      owes: round2_(mine.filter(s => s.status === "Unpaid").reduce((n, s) => n + s.total, 0)),
      bought: round2_(mine.filter(s => s.status === "Paid").reduce((n, s) => n + s.total, 0)), orders: mine.length,
      last: mine.length ? mine.reduce((a, s) => (s.ms > a.ms ? s : a)).day : "" };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { products: BULK_PRODUCTS, vat: VAT_RATE * 100, rows: rows, unpaid: unpaid, cancelMinutes: BULK_CANCEL_MINUTES, toDeliver: toDeliver_(all), company: companyInfo_(),
    owes: Object.keys(owes).map(k => owes[k]).sort((a, b) => b.total - a.total), owedTotal: round2_(unpaid.reduce((n, s) => n + s.total, 0)),
    customers: customers,
    today: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd") };
}
// The customer pays a phone order
function payBulk_(data, who) {
  const r = rowsOf_(BULK_SHEET).filter(x => x.str("ID") === String(data.id))[0];
  if (!r) throw new Error("No such sale");
  if (r.str("Status") !== "Unpaid") throw new Error("BULK_NOT_UNPAID");
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BULK_SHEET);
  ensureCols_(sheet, BULK_HEADERS);
  const h = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String), now = new Date();
  const set = (k, v) => sheet.getRange(r.row, h.indexOf(k) + 1).setValue(v);
  const method = PAY_METHODS.indexOf(data.method) >= 0 ? data.method : "Cash";
  set("Status", "Paid"); set("Payment", method); set("Paid at", now); set("Paid by", who.name);
  set("Paid day", "'" + Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyy-MM-dd"));
  return bulkRows_().filter(s => s.id === String(data.id))[0];
}
function saveBulk_(data, who) {
  const clip = (v, n) => text_(safe_(String(v == null ? "" : v).trim().slice(0, n)));
  const later = !!data.later; // a phone order: the customer pays later
  // ordered ahead: delivered on a chosen day (tomorrow, or later)
  const ahead = !!data.ahead, tz = Session.getScriptTimeZone();
  const todayText = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  if (ahead && !(/^\d{4}-\d{2}-\d{2}$/.test(String(data.readyOn || "")) && String(data.readyOn) >= todayText)) throw new Error("BULK_DATE");
  // The customer: a saved one (customerId), a new one saved now (newCustomer), or a one-time client (not saved)
  let customer, phone, customerId = "";
  if (data.customerId) {
    const c = custRows_().filter(x => x.id === String(data.customerId) && x.active)[0];
    if (!c) throw new Error("No such customer");
    customer = text_(c.name); phone = c.phone; customerId = c.id;
  } else if (data.newCustomer) {
    const c = saveMeatCustomer_(data.newCustomer, who);
    customer = text_(c.name); phone = c.phone; customerId = c.id;
  } else {
    customer = clip(data.customer, 80); phone = String(clip(data.phone, 30) || "").replace(/^'/, "");
    if (!customer && later) throw new Error("BULK_CUSTOMER"); // somebody has to pay later: a name is needed
    if (!customer) customer = "One-time customer";
  }
  const lines = (Array.isArray(data.lines) ? data.lines : []).slice(0, 30).map(x => {
    const p = BULK_PRODUCTS.filter(b => b.id === String(x.id))[0];
    if (!p) throw new Error("BULK_PRODUCT");
    const qty = p.unit === "kg" ? Math.round((Number(x.qty) || 0) * 10) / 10 : Math.round(Number(x.qty) || 0);
    const price = Number(String(x.price || "").replace(/[, ]/g, ""));
    if (!(qty > 0) || qty > 100000) throw new Error("BULK_QTY:" + p.en);
    if (!(price > 0) || price > 10000000) throw new Error("BULK_PRICE:" + p.en);
    return { id: p.id, en: p.en, am: p.am, unit: p.unit, qty: qty, price: round2_(price), sum: round2_(qty * price), note: clip(x.note, 60) };
  });
  if (!lines.length) throw new Error("EMPTY");
  const subtotal = round2_(lines.reduce((n, l) => n + l.sum, 0)), vat = round2_(subtotal * VAT_RATE), total = round2_(subtotal + vat);
  const method = later ? "" : PAY_METHODS.indexOf(data.method) >= 0 ? data.method : "Cash";
  const dayOrBlank = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? "'" + v : "");
  const id = "B" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(), now = new Date();
  const today = Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyy-MM-dd");
  const text = lines.map(l => (l.unit === "kg" ? l.qty + " kg " : l.qty + " × ") + l.en + " @ " + l.price + (l.note ? " (" + l.note + ")" : "")).join("\n");
  const sheet = sheet_(BULK_SHEET, BULK_HEADERS);
  ensureCols_(sheet, BULK_HEADERS);
  sheet.appendRow([id, now, "'" + today, later ? "Unpaid" : "Paid", customer,
    phone ? "'" + phone : "", text, JSON.stringify(lines), subtotal, vat, total, method, who.name, clip(data.note, 200),
    later ? dayOrBlank(data.payBy) : "", ahead ? dayOrBlank(data.readyOn) : "", later ? "" : "'" + today, later ? "" : now, later ? "" : who.name, customerId ? "'" + customerId : "",
    ahead ? "Order" : "Now", ahead ? "" : now, ahead ? "" : who.name, ""]);
  const plain = v => String(v || "").replace(/^'/, "");
  lines.forEach(l => { l.note = plain(l.note); });
  return { id: id, customer: plain(customer), phone: plain(phone), customerId: customerId, items: lines, subtotal: subtotal, vat: vat, total: total, payment: method, cashier: who.name,
    status: later ? "Unpaid" : "Paid", time: Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm"),
    deliver: ahead ? "Order" : "Now", readyOn: ahead ? String(data.readyOn) : "", payBy: later ? String(data.payBy || "") : "" };
}
// A mistake: the cashier cancels their own paid sale within 30 minutes; an order not paid yet can be cancelled
// by any butcher cashier (the customer called it off); admin any time
function cancelBulk_(data, who) {
  const r = rowsOf_(BULK_SHEET).filter(x => x.str("ID") === String(data.id))[0];
  if (!r) throw new Error("No such sale");
  const t = r.get("Time"), ms = t instanceof Date ? t.getTime() : Date.parse(t) || 0;
  const unpaid = r.str("Status") === "Unpaid";
  if (who.role !== "admin" && !unpaid && (r.str("Cashier") !== who.name || Date.now() - ms > BULK_CANCEL_MINUTES * 60000)) throw new Error("BULK_CANCEL");
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BULK_SHEET);
  sheet.getRange(r.row, BULK_HEADERS.indexOf("Status") + 1).setValue("Cancelled");
  const iN = BULK_HEADERS.indexOf("Note") + 1, old = String(sheet.getRange(r.row, iN).getValue() || "");
  sheet.getRange(r.row, iN).setValue((old ? old + "\n" : "") + "Cancelled by " + who.name + (data.reason ? ": " + String(data.reason).slice(0, 120) : ""));
}


/* ======================================================================
 * Orders to suppliers (inventory, admin): what the store orders, with a number, printed as a PDF for the supplier.
 * The PDF carries the company's name and logo and the details of the person who ordered (to contact).
 * ==================================================================== */
const PO_SHEET = "Supplier orders";
const PO_HEADERS = ["Number", "Day", "Supplier", "Supplier phone", "Items", "Lines", "Needed by", "Deliver to", "Note", "Status",
  "By", "By user", "By phone", "By email", "Time", "Closed", "Closed by", "Received lines", "Compliant", "Invoice"];
const PO_STATUS = ["Sent", "Received", "Cancelled"];
const COMPANY_ = { name: "Selam Village", am: "ሰላም ቪሌጅ", address: "Giorgis, next to Wube Berha Apartment, Addis Ababa, Ethiopia" };
// The company's details printed on bills, receipts and orders: name, address, phone, TIN, VAT registration number.
// The admin fills them in under Settings.
function companyInfo_() {
  let c = {};
  try { c = JSON.parse(PropertiesService.getScriptProperties().getProperty("COMPANY_INFO") || "{}"); } catch (err) { c = {}; }
  return { name: c.name || COMPANY_.name, am: c.am || COMPANY_.am, address: c.address || COMPANY_.address, phone: c.phone || BUSINESS_PHONE,
    email: c.email || "", tin: c.tin || "", vatReg: c.vatReg || "", footer: c.footer || "" };
}
function saveCompany_(data, who) {
  if (who.role !== "admin") throw new Error("NOT_ALLOWED");
  const clip = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const c = { name: clip(data.name, 60), am: clip(data.am, 60), address: clip(data.address, 160), phone: clip(data.phone, 40), email: clip(data.email, 80),
    tin: clip(data.tin, 30), vatReg: clip(data.vatReg, 30), footer: clip(data.footer, 160) };
  PropertiesService.getScriptProperties().setProperty("COMPANY_INFO", JSON.stringify(c));
  return companyInfo_();
}
function poRows_() {
  return rowsOf_(PO_SHEET).filter(r => r.str("Number")).map(r => {
    let lines = [];
    try { lines = JSON.parse(r.str("Lines") || "[]"); } catch (err) { lines = []; }
    return { row: r.row, number: r.str("Number"), day: r.get("Day") ? dayText_(r.get("Day")) : "", supplier: r.str("Supplier"), phone: r.str("Supplier phone"),
      lines: lines, neededBy: r.get("Needed by") ? dayText_(r.get("Needed by")) : "", deliverTo: r.str("Deliver to"), note: r.str("Note"),
      status: r.str("Status") || "Sent", by: r.str("By"), byUser: r.str("By user"), byPhone: r.str("By phone"), byEmail: r.str("By email"),
      closedBy: r.str("Closed by"), received: (() => { try { return JSON.parse(r.str("Received lines") || "[]"); } catch (err) { return []; } })(),
      compliant: r.str("Compliant"), invoice: r.str("Invoice") };
  });
}
// the person who orders: their name, phone and email from the staff list (to put on the PDF)
function poContact_(who) {
  const s = publicStaff_().filter(x => x.user === who.user)[0] || {};
  return { name: who.name, phone: s.phone || BUSINESS_PHONE, email: s.email || "", title: who.title || "" };
}
function listPOs_(who) {
  const all = poRows_().reverse();
  const suppliers = {};
  all.forEach(o => { const k = o.supplier.toLowerCase(); if (!suppliers[k]) suppliers[k] = { name: o.supplier, phone: o.phone }; });
  return { orders: all.slice(0, 200), contact: poContact_(who), company: companyInfo_(),
    suppliers: Object.keys(suppliers).map(k => suppliers[k]).sort((a, b) => a.name.localeCompare(b.name)),
    today: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd") };
}
function savePO_(data, who) {
  const clip = (v, n) => text_(safe_(String(v == null ? "" : v).trim().slice(0, n)));
  const plain = v => String(v).replace(/^'/, "");
  if (!String(data.supplier || "").trim()) throw new Error("PO_SUPPLIER");
  const stock = {};
  listStock_().forEach(s => { stock[s.id] = s; });
  const lines = (Array.isArray(data.lines) ? data.lines : []).slice(0, 60).map(x => {
    const s = stock[String(x.id)], name = s ? s.name : String(x.name || "").trim().slice(0, 80);
    const qty = Math.round((Number(String(x.qty || "").replace(/[, ]/g, "")) || 0) * 1000) / 1000;
    if (!name) return null;
    if (!(qty > 0)) throw new Error("PO_QTY:" + name);
    return { id: s ? s.id : "", name: safe_(name), unit: safe_(s ? s.unit : String(x.unit || "").trim().slice(0, 20)), qty: qty, note: safe_(String(x.note || "").trim().slice(0, 80)) };
  }).filter(Boolean);
  if (!lines.length) throw new Error("PO_EMPTY");
  const day = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? "'" + s : "");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const year = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy");
    const n = poRows_().filter(o => o.number.indexOf("PO-" + year + "-") === 0).length + 1;
    const number = "PO-" + year + "-" + ("000" + n).slice(-4);
    const c = poContact_(who), today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    sheet_(PO_SHEET, PO_HEADERS).appendRow(["'" + number, "'" + today, clip(data.supplier, 80), "'" + plain(clip(data.phone, 30)),
      lines.map(l => l.qty + (l.unit ? " " + l.unit : " ×") + " " + l.name).join("\n"), JSON.stringify(lines), day(data.neededBy),
      clip(data.deliverTo, 160), clip(data.note, 400), "Sent", who.name, who.user, "'" + c.phone, c.email, new Date(), "", ""]);
    return poRows_().filter(o => o.number === number)[0];
  } finally {
    lock.releaseLock();
  }
}
function setPOStatus_(data, who) {
  const o = poRows_().filter(x => x.number === String(data.number))[0];
  if (!o) throw new Error("No such order");
  const status = String(data.status);
  if (status !== "Cancelled") throw new Error("Unknown status"); // received: through receivePO (each line checked)
  if (o.status !== "Sent") throw new Error("PO_CLOSED");
  const sh = sheet_(PO_SHEET, PO_HEADERS), col = h => PO_HEADERS.indexOf(h) + 1;
  sh.getRange(o.row, col("Status")).setValue(status);
  sh.getRange(o.row, col("Closed")).setValue(new Date());
  sh.getRange(o.row, col("Closed by")).setValue(who.name);
}


/* ---------- Bulk orders for a day: to prepare, weigh and dispatch ---------- */
// still to deliver (not cancelled, not dispatched), soonest first
function toDeliver_(all) {
  return (all || bulkRows_()).filter(s => s.deliver === "Order" && !s.dispatchedAt && s.status !== "Cancelled")
    .sort((a, b) => (a.readyOn || "9").localeCompare(b.readyOn || "9") || a.ms - b.ms)
    .map(s => ({ id: s.id, customer: s.customer, phone: s.phone, readyOn: s.readyOn, items: s.items, note: s.note, status: s.status, total: s.total, time: s.time }));
}
// The butcher counter: the orders to deliver (no prices) and what went out today
function listDispatch_() {
  const all = bulkRows_(), today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
  const strip = s => ({ id: s.id, customer: s.customer, phone: s.phone, readyOn: s.readyOn, note: s.note, paid: s.status === "Paid",
    items: s.items.map(l => ({ id: l.id, en: l.en, am: l.am, unit: l.unit, qty: l.qty, note: l.note || "" })) });
  return { today: today, orders: toDeliver_(all).map(strip),
    done: all.filter(s => s.deliver === "Order" && String(s.dispatchedAt).slice(0, 10) === today).map(s => Object.assign(strip(s), { weight: s.weight, dispatchedAt: s.dispatchedAt, dispatchedBy: s.dispatchedBy })) };
}
// On the delivery day: the total weight is written and the order goes out (earlier only when asked for)
function dispatchBulk_(data, who) {
  const s = bulkRows_().filter(x => x.id === String(data.id))[0];
  if (!s || s.deliver !== "Order") throw new Error("No such order");
  if (s.status === "Cancelled") throw new Error("CANCELLED");
  if (s.dispatchedAt) throw new Error("BULK_DISPATCHED");
  const kg = Math.round((Number(String(data.weight || "").replace(",", ".")) || 0) * 100) / 100;
  if (!(kg > 0) || kg > 100000) throw new Error("BULK_WEIGHT");
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
  if (s.readyOn && s.readyOn > today && !data.early) throw new Error("BULK_EARLY:" + s.readyOn);
  const sh = sheet_(BULK_SHEET, BULK_HEADERS);
  ensureCols_(sh, BULK_HEADERS);
  const col = h => BULK_HEADERS.indexOf(h) + 1;
  sh.getRange(s.row, col("Dispatched at")).setValue(new Date());
  sh.getRange(s.row, col("Dispatched by")).setValue(who.name);
  sh.getRange(s.row, col("Weight kg")).setValue(kg);
}
// The owner: what the customers ordered ahead, day by day, added up per product (to buy the animals in time)
function orderedAhead_() {
  const byDay = {};
  toDeliver_().forEach(s => {
    const d = s.readyOn || "";
    const day = byDay[d] = byDay[d] || { day: d, products: {}, orders: [] };
    s.items.forEach(l => {
      const p = day.products[l.id] = day.products[l.id] || { id: l.id, en: l.en, am: l.am, unit: l.unit, qty: 0 };
      p.qty = Math.round((p.qty + Number(l.qty)) * 10) / 10;
    });
    day.orders.push({ id: s.id, customer: s.customer, items: s.items.map(l => (l.unit === "kg" ? l.qty + " kg " : l.qty + " × ") + l.en).join(", "), paid: s.status === "Paid" });
  });
  return Object.keys(byDay).sort().map(k => ({ day: byDay[k].day, products: Object.keys(byDay[k].products).map(p => byDay[k].products[p]), orders: byDay[k].orders }));
}

// The delivery of an order arrives: each line is checked (received quantity, as ordered or not) and the price paid
// written; what arrived goes into the store and into the purchases (the prices count in the owner's profit).
function receivePO_(data, who) {
  const o = poRows_().filter(x => x.number === String(data.number))[0];
  if (!o) throw new Error("No such order");
  if (o.status !== "Sent") throw new Error("PO_CLOSED");
  const got = {};
  (Array.isArray(data.lines) ? data.lines : []).forEach(l => { got[Number(l.i)] = l; });
  const received = o.lines.map((l, i) => {
    const g = got[i] || {};
    const qty = Math.max(0, Math.round((Number(String(g.qty == null ? l.qty : g.qty).replace(",", ".")) || 0) * 1000) / 1000);
    const price = Number(String(g.price == null ? "" : g.price).replace(/[, ]/g, "")) || 0;
    if (qty > 0 && !(price > 0)) throw new Error("PRICE_NEEDED_FOR:" + l.name);
    const ok = !!g.ok && Math.abs(qty - l.qty) < 1e-9;
    return { id: l.id, name: l.name, unit: l.unit, ordered: l.qty, qty: qty, price: price, ok: ok, note: safe_(String(g.note || "").trim().slice(0, 120)) };
  });
  if (!received.some(l => l.qty > 0)) throw new Error("EMPTY");
  const ref = (o.number + " " + o.supplier + (data.invoice ? " · " + String(data.invoice) : "")).slice(0, 60);
  const lines = received.filter(l => l.id && l.qty > 0).map(l => ({ id: l.id, qty: l.qty, price: l.price }));
  if (lines.length) stockIn_({ lines: lines, ref: ref }, who);
  const compliant = received.every(l => l.ok);
  const sh = sheet_(PO_SHEET, PO_HEADERS);
  ensureCols_(sh, PO_HEADERS);
  const col = h => PO_HEADERS.indexOf(h) + 1;
  sh.getRange(o.row, col("Status")).setValue("Received");
  sh.getRange(o.row, col("Closed")).setValue(new Date());
  sh.getRange(o.row, col("Closed by")).setValue(who.name);
  sh.getRange(o.row, col("Received lines")).setValue(JSON.stringify(received));
  sh.getRange(o.row, col("Compliant")).setValue(compliant ? "Yes" : "No");
  sh.getRange(o.row, col("Invoice")).setValue(text_(safe_(String(data.invoice || "").trim().slice(0, 40))));
  return poRows_().filter(x => x.number === o.number)[0];
}


/* ---------- Salaries (owner): who to pay this month; a tick when paid ---------- */
// The salary is written by the general manager when they register the person (Staff); a month started or ended
// part-way is paid for the days worked.
const SALARY_SHEET = "Salary payments";
const SALARY_HEADERS = ["Month", "User", "Name", "Amount", "Paid at", "By"];
function salaryPaid_(m) {
  const paid = {};
  rowsOf_(SALARY_SHEET).forEach(r => { if (r.str("Month") === m && r.str("User")) paid[r.str("User")] = { amount: Number(r.get("Amount")) || 0, at: r.get("Paid at") instanceof Date ? Utilities.formatDate(r.get("Paid at"), Session.getScriptTimeZone(), "yyyy-MM-dd") : r.str("Paid at"), by: r.str("By"), row: r.row }; });
  return paid;
}
function listSalaries_(month) {
  const m = monthOf_(month), paid = salaryPaid_(m);
  const rows = payroll_(m).map(p => Object.assign(p, { paid: !!paid[p.user], paidAt: paid[p.user] ? paid[p.user].at : "", paidBy: paid[p.user] ? paid[p.user].by : "", paidAmount: paid[p.user] ? paid[p.user].amount : 0 }))
    .sort((a, b) => a.paid - b.paid || a.name.localeCompare(b.name));
  return { month: m, rows: rows, total: round2_(rows.reduce((n, r) => n + r.pay, 0)), paidTotal: round2_(rows.filter(r => r.paid).reduce((n, r) => n + r.paidAmount, 0)),
    left: round2_(rows.filter(r => !r.paid).reduce((n, r) => n + r.pay, 0)), noSalary: staffList_().filter(s => !s.pending && !s.archived && s.role !== "admin" && s.role !== "owner" && !(s.salary > 0)).map(s => s.name) };
}
// paid: a tick; unticked again (a mistake): the line is removed
function markSalary_(data, who) {
  const m = monthOf_(data.month), user = String(data.user || "");
  const p = payroll_(m).filter(x => x.user === user)[0];
  if (!p) throw new Error("No salary for this person this month");
  const paid = salaryPaid_(m)[user];
  const sh = sheet_(SALARY_SHEET, SALARY_HEADERS);
  if (data.paid) { if (!paid) sh.appendRow(["'" + m, user, text_(p.name), p.pay, new Date(), who.name]); }
  else if (paid) sh.deleteRow(paid.row);
}


/* ---------- A bulk order changes before it is delivered (not paid yet): new quantities, the totals follow ---------- */
function editBulk_(data, who) {
  const s = bulkRows_().filter(x => x.id === String(data.id))[0];
  if (!s) throw new Error("No such order");
  if (s.status !== "Unpaid") throw new Error("BULK_EDIT_PAID");
  if (s.deliver === "Order" ? !!s.dispatchedAt : true) throw new Error("BULK_EDIT_DELIVERED");
  const q = {};
  (Array.isArray(data.lines) ? data.lines : []).forEach(l => { q[Number(l.i)] = Number(String(l.qty).replace(",", ".")); });
  const before = s.items.map(l => (l.unit === "kg" ? l.qty + " kg " : l.qty + " × ") + l.en).join(", ");
  const items = s.items.map((l, i) => {
    if (q[i] === undefined || isNaN(q[i])) return l;
    const qty = l.unit === "kg" ? Math.round(q[i] * 10) / 10 : Math.round(q[i]);
    if (qty < 0 || qty > 100000) throw new Error("BULK_QTY:" + l.en);
    return Object.assign({}, l, { qty: qty, sum: round2_(qty * l.price) });
  }).filter(l => l.qty > 0);
  if (!items.length) throw new Error("BULK_EDIT_EMPTY");
  const subtotal = round2_(items.reduce((n, l) => n + l.sum, 0)), vat = round2_(subtotal * VAT_RATE), total = round2_(subtotal + vat);
  const text = items.map(l => (l.unit === "kg" ? l.qty + " kg " : l.qty + " × ") + l.en + " @ " + l.price + (l.note ? " (" + l.note + ")" : "")).join("\n");
  const sh = sheet_(BULK_SHEET, BULK_HEADERS), col = h => BULK_HEADERS.indexOf(h) + 1;
  sh.getRange(s.row, col("Items")).setValue(text_(text));
  sh.getRange(s.row, col("Items data")).setValue(JSON.stringify(items));
  sh.getRange(s.row, col("Subtotal")).setValue(subtotal);
  sh.getRange(s.row, col("VAT")).setValue(vat);
  sh.getRange(s.row, col("Total")).setValue(total);
  const old = String(sh.getRange(s.row, col("Note")).getValue() || "");
  sh.getRange(s.row, col("Note")).setValue(text_((old ? old + "\n" : "") + "Changed by " + who.name + " (was: " + before + ")"));
}

/* ---------- The owner's buying plan: animals are bought only on market days (Wednesday, Friday, Sunday) ----------
 * An order delivered on day D is bought on the last market day before D. Sheep and goats are counted as ordered;
 * ox parts sold by the kilo become a number of oxen (kg ÷ the meat one ox gives, set by the owner). */
const MARKET_DAYS = [3, 5, 0]; // Wednesday, Friday, Sunday (0 = Sunday)
const DAY_NAMES_ = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function buyPlan_() {
  const tz = Session.getScriptTimeZone(), today = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  const oxYield = Number(PropertiesService.getScriptProperties().getProperty("OX_YIELD")) || 150;
  const dow = d => new Date(d + "T12:00:00Z").getUTCDay();
  const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const buyDayFor = d => { // the last market day before the delivery day, not in the past
    for (let k = 1; k <= 7; k++) { const b = add(d, -k); if (b < today) break; if (MARKET_DAYS.indexOf(dow(b)) >= 0) return b; }
    return "";
  };
  const plan = {}, late = [];
  toDeliver_().forEach(s => {
    const deliver = s.readyOn || today, buy = buyDayFor(deliver);
    const order = { id: s.id, customer: s.customer, deliver: deliver, items: s.items.map(l => (l.unit === "kg" ? l.qty + " kg " : l.qty + " × ") + l.en).join(", "), paid: s.status === "Paid" };
    if (!buy) { late.push(order); return; }
    const p = plan[buy] = plan[buy] || { day: buy, weekday: DAY_NAMES_[dow(buy)], sheep: 0, goat: 0, oxWhole: 0, oxKg: 0, orders: [] };
    s.items.forEach(l => {
      if (l.id === "sheep") p.sheep += Number(l.qty);
      else if (l.id === "goat") p.goat += Number(l.qty);
      else if (l.id === "ox_whole") p.oxWhole += Number(l.qty);
      else if (String(l.id).indexOf("ox_") === 0) p.oxKg = Math.round((p.oxKg + Number(l.qty)) * 10) / 10;
    });
    p.orders.push(order);
  });
  const days = Object.keys(plan).sort().map(k => { const p = plan[k]; p.oxen = p.oxWhole + (p.oxKg > 0 ? Math.ceil(p.oxKg / oxYield) : 0); return p; });
  // the next market days (to show when the next chances to buy are)
  const next = [];
  for (let k = 0; next.length < 3 && k < 14; k++) { const d = add(today, k); if (MARKET_DAYS.indexOf(dow(d)) >= 0) next.push({ day: d, weekday: DAY_NAMES_[dow(d)] }); }
  return { today: today, oxYield: oxYield, days: days, late: late, next: next };
}


/* ---------- The general manager: the admin turns each part of their work on or off ----------
 * A part that is off disappears from the manager's menu and its server actions are refused
 * (an action shared by several parts stays allowed while one of them is on). */
const MANAGER_FEATURES = [
  { key: "reports", name: "Reports", views: ["reports"], actions: ["report", "kpis", "insights"] },
  { key: "rooms", name: "Rooms and bookings", views: ["rooms"], actions: ["listRes"] },
  { key: "kitchen", name: "Kitchen and website orders", views: ["kitchen", "orders"], actions: ["listFood", "orders", "listTable"] },
  { key: "floor", name: "Waiter, bar and butcher screens", views: ["waiter", "bar", "butcher"], actions: ["listTable"] },
  { key: "stock", name: "Stock, store and breakages", views: ["stock", "store", "storereq", "storelog", "breaks"], actions: ["listStock", "listStore", "listBreaks"] },
  { key: "team", name: "Staff accounts and team plan", views: ["team", "staff"], actions: ["listStaff", "saveStaff", "setStaffActive", "approveStaff", "refuseStaff", "archiveStaff", "restoreStaff", "saveRole", "deleteRole", "saveAssign"] },
  { key: "leave", name: "Holidays", views: ["leave"], actions: ["listLeave", "saveLeave", "deleteLeave", "listStaff"] },
  { key: "tables", name: "Rooms & tables layout", views: ["tables"], actions: ["getLayout", "saveLayout", "saveAssign"] },
  { key: "dishes", name: "Dishes and prices", views: ["dishes"], actions: ["listDishes", "saveDish", "listStock"] },
  { key: "offers", name: "Offers to clients", views: ["offers"], actions: ["listOffers"] },
  { key: "reviews", name: "Guest reviews", views: ["reviews"], actions: ["listReviews", "setReview"] },
];
function managerOff_() {
  try { const a = JSON.parse(PropertiesService.getScriptProperties().getProperty("MANAGER_OFF") || "[]"); return Array.isArray(a) ? a : []; } catch (err) { return []; }
}
function managerOffViews_() {
  const off = managerOff_();
  return MANAGER_FEATURES.filter(f => off.indexOf(f.key) >= 0).reduce((a, f) => a.concat(f.views), []);
}
function managerBlocked_(action) {
  const off = managerOff_(), feats = MANAGER_FEATURES.filter(f => f.actions.indexOf(action) >= 0);
  return feats.length > 0 && feats.every(f => off.indexOf(f.key) >= 0);
}
function managerFeatures_() {
  const off = managerOff_();
  return MANAGER_FEATURES.map(f => ({ key: f.key, name: f.name, on: off.indexOf(f.key) < 0 }));
}
function saveManagerFeatures_(data) {
  const keys = MANAGER_FEATURES.map(f => f.key), on = Array.isArray(data.on) ? data.on.map(String) : [];
  PropertiesService.getScriptProperties().setProperty("MANAGER_OFF", JSON.stringify(keys.filter(k => on.indexOf(k) < 0)));
}


/* ---------- Every role: the admin turns screens on or off with one click (Settings) ----------
 * ROLE_OFF = { role: { views: ["bar", ...], all: true|false } }. A screen that is off leaves that role's menu;
 * with every screen off ("all") the role is switched off: its accounts can sign in but the server refuses everything else. */
function roleOff_() {
  try { const o = JSON.parse(PropertiesService.getScriptProperties().getProperty("ROLE_OFF") || "{}"); return o && typeof o === "object" ? o : {}; } catch (err) { return {}; }
}
function roleOffViews_(role) {
  const o = roleOff_()[role] || {}, views = Array.isArray(o.views) ? o.views : [];
  return role === "manager" ? managerOffViews_().concat(views) : views;
}
function roleAllOff_(role) { return !!(roleOff_()[role] || {}).all; }
function saveRoleScreens_(data) {
  const role = String(data.role || "");
  if (ROLES.indexOf(role) < 0 || role === "admin") throw new Error("BAD_ROLE");
  const views = (Array.isArray(data.off) ? data.off : []).map(String).filter(v => /^[a-z]{2,20}$/.test(v)).slice(0, 60);
  const o = roleOff_();
  if (!views.length && !data.all) delete o[role]; else o[role] = { views: views, all: !!data.all };
  PropertiesService.getScriptProperties().setProperty("ROLE_OFF", JSON.stringify(o));
}
