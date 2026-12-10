/* ======================================================================
 * When to order next: a small model that learns, for every stock item, how much is used each day
 * (from "Stock moves": sales and breakages, minus cancellations) and how long the suppliers take to deliver
 * (from "Supplier orders": the day ordered and the day received). From that it says when to order and how much.
 *
 * What it learns, item by item, from the last FC_DAYS days:
 *  - the usual use per day, with recent days counting more (an exponentially weighted average, so it follows
 *    busier or quieter weeks by itself);
 *  - the weekday pattern (e.g. more beer on Saturday), pulled towards "no difference" while there are few weeks of data;
 *  - how much the use jumps around (the misses of its own one-day-ahead guesses), for a safety margin;
 *  - the delivery time of the suppliers who brought it (median), else of all suppliers, else FC_LEAD_DEFAULT days.
 * Then it plays the coming days forward from what is in the store and on the shelves (plus what is already ordered)
 * and finds the last day an order still arrives before the item runs short.
 * It also checks itself: how close its guesses for the last 7 days came to what was really used.
 * ==================================================================== */
const FC_DAYS = 120;          // the history it learns from
const FC_COVER = 14;          // an order should last this many days after it arrives
const FC_LEAD_DEFAULT = 2;    // delivery days while no supplier order has been received yet
const FC_MIN_DAYS = 7;        // fewer days of history than this: still learning
const FC_ALPHA = 0.15;        // how fast the usual use follows change (0..1)
const FC_Z = 1.65;            // safety margin: covers about 95% of the ups and downs

function refillForecast_() {
  const tz = Session.getScriptTimeZone();
  const DAY = 864e5;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(today.getTime() - FC_DAYS * DAY);
  const stock = listStock_().filter(s => s.active);
  const ids = {};
  stock.forEach(s => { ids[s.id] = true; });

  // 1. Use per item per day (days before today; today is not over yet)
  const use = {}, firstSeen = {};
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MOVES_SHEET);
  if (sh && sh.getLastRow() >= 2) {
    const last = sh.getLastRow(), from = Math.max(2, last - 30000 + 1);
    sh.getRange(from, 1, last - from + 1, MOVES_HEADERS.length).getValues().forEach(r => {
      const t = r[0] instanceof Date ? r[0] : new Date(r[0]);
      const id = String(r[2]);
      if (!ids[id] || isNaN(t)) return;
      if (!firstSeen[id] || t < firstSeen[id]) firstSeen[id] = t;
      const reason = String(r[6]), ch = Number(r[4]) || 0;
      if (reason !== "Sale" && reason !== "Broken" && reason !== "Cancelled") return;
      const d = Math.floor((t.getTime() - start.getTime()) / DAY);
      if (d < 0 || d >= FC_DAYS) return;
      (use[id] = use[id] || new Array(FC_DAYS).fill(0))[d] += -ch; // a sale is −, a cancelled sale gives back +
    });
  }

  // 2. Delivery times, and what is already ordered but not here yet
  const lead = {}, leadAll = [], pending = {}, lastSupplier = {};
  try {
    const closedOf = {};
    rowsOf_(PO_SHEET).forEach(r => { closedOf[r.str("Number")] = r.get("Closed"); });
    poRows_().forEach(o => {
      const day = o.day ? new Date(o.day + "T00:00:00") : null;
      const lineIds = (o.lines || []).map(l => String(l.id || "")).filter(Boolean);
      if (o.status === "Sent") (o.lines || []).forEach(l => { if (l.id) pending[l.id] = (pending[l.id] || 0) + (Number(l.qty) || 0); });
      if (o.status !== "Received" || !day) return;
      const closed = closedOf[o.number];
      const c = closed instanceof Date ? closed : closed ? new Date(closed) : null;
      if (!c || isNaN(c)) return;
      const days = Math.max(0, Math.round((c.getTime() - day.getTime()) / DAY));
      leadAll.push(days);
      lineIds.forEach(id => { (lead[id] = lead[id] || []).push(days); lastSupplier[id] = o.supplier; });
    });
  } catch (err) {}
  const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
  const leadAny = median(leadAll);

  const fmtDay = d => Utilities.formatDate(d, tz, "yyyy-MM-dd");
  const r2 = n => Math.round(n * 100) / 100;
  const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  const items = stock.map(s => {
    const onHand = Math.max(0, s.warehouse) + Math.max(0, s.inStock), coming = pending[s.id] || 0;
    const base = { id: s.id, name: s.name, unit: s.unit, store: s.store, onHand: r2(onHand), coming: r2(coming) };
    const seen = firstSeen[s.id];
    const n = seen ? Math.min(FC_DAYS, Math.floor((today.getTime() - Math.max(seen.getTime(), start.getTime())) / DAY)) : 0;
    const y = (use[s.id] || new Array(FC_DAYS).fill(0)).slice(FC_DAYS - n);
    const total = y.reduce((a, b) => a + b, 0);
    if (n < FC_MIN_DAYS) return Object.assign(base, { status: "learning", dataDays: n });
    if (!(total > 0)) return Object.assign(base, { status: "unused", dataDays: n });
    const wdOf = i => new Date(today.getTime() - (n - i) * DAY).getDay();

    // weekday pattern, pulled towards 1 (no difference) with little data
    const avg = total / n, sumW = [0, 0, 0, 0, 0, 0, 0], cntW = [0, 0, 0, 0, 0, 0, 0];
    y.forEach((v, i) => { sumW[wdOf(i)] += v; cntW[wdOf(i)]++; });
    const K = 2;
    const fW = sumW.map((sw, w) => ((sw + K * avg) / (cntW[w] + K)) / avg);

    // usual use per day (weekday pattern taken out), following change; and its one-day-ahead misses
    let level = null;
    const miss = [], guess = [];
    y.forEach((v, i) => {
      const f = fW[wdOf(i)];
      if (level !== null) { const g = level * f; guess.push({ g: g, v: v }); miss.push(v - g); }
      const x = v / f;
      level = level === null ? x : FC_ALPHA * x + (1 - FC_ALPHA) * level;
    });
    const tail = miss.slice(-28);
    const sd = tail.length > 1 ? Math.sqrt(tail.reduce((a, m) => a + m * m, 0) / tail.length) : level;
    const wk = guess.slice(-7), wg = wk.reduce((a, x) => a + x.g, 0), wv = wk.reduce((a, x) => a + x.v, 0);
    const accuracy = wv > 0 ? Math.max(0, Math.round(100 * (1 - Math.abs(wg - wv) / wv))) : null;

    // delivery time for this item
    const L = lead[s.id] ? median(lead[s.id]) : leadAny !== null ? leadAny : FC_LEAD_DEFAULT;
    const leadDays = Math.max(0, Math.round(L));
    const safety = FC_Z * sd * Math.sqrt(Math.max(1, leadDays));

    // play the coming days forward (today counts as day 0)
    const H = 180, cum = [0];
    for (let k = 0; k < H; k++) cum.push(cum[k] + level * fW[new Date(today.getTime() + k * DAY).getDay()]);
    const have = onHand + coming;
    let runOut = -1, orderBy = -1;
    for (let k = 0; k < H; k++) if (cum[k + 1] >= have) { runOut = k; break; }
    // the last day k such that an order made on day k (arriving k + lead) still finds at least the safety margin
    for (let k = 0; k + leadDays < H; k++) { if (have - cum[k + leadDays] <= safety) { orderBy = k; break; } }
    const orderDay = orderBy < 0 ? -1 : orderBy;
    const qty = orderDay < 0 ? 0 : Math.ceil(Math.max(0, (cum[Math.min(H, orderDay + leadDays + FC_COVER)] - cum[orderDay]) + safety - Math.max(0, have - cum[orderDay])));
    const busiest = fW.indexOf(Math.max.apply(null, fW));
    const next7 = (cum[7] - cum[0]) / 7;
    return Object.assign(base, {
      status: orderDay < 0 ? "ok" : orderDay === 0 ? (runOut >= 0 && runOut < leadDays ? "late" : "now") : orderDay <= 3 ? "soon" : "ok",
      dataDays: n, perDay: r2(next7), sd: r2(sd), leadDays: leadDays, leadLearned: !!lead[s.id], supplier: lastSupplier[s.id] || "",
      runOut: runOut < 0 ? "" : fmtDay(new Date(today.getTime() + runOut * DAY)), daysLeft: runOut < 0 ? null : runOut,
      orderBy: orderDay < 0 ? "" : fmtDay(new Date(today.getTime() + orderDay * DAY)), orderIn: orderDay < 0 ? null : orderDay,
      qty: qty, safety: Math.ceil(safety), accuracy: accuracy,
      busyDay: fW[busiest] > 1.25 && n >= 21 ? WD[busiest] : "", busyBy: Math.round((fW[busiest] - 1) * 100),
      busyDays: n >= 21 ? fW.map((f, w) => ({ w: w, f: f })).filter(x => x.f > 1.25).sort((a, b) => b.f - a.f).slice(0, 3).map(x => WD[x.w]) : [],
    });
  });
  const rank = { late: 0, now: 1, soon: 2, ok: 3, learning: 4, unused: 5 };
  items.sort((a, b) => rank[a.status] - rank[b.status] || (a.orderIn == null ? 999 : a.orderIn) - (b.orderIn == null ? 999 : b.orderIn) || a.name.localeCompare(b.name));
  return { items: items, today: fmtDay(today), cover: FC_COVER, leadDefault: FC_LEAD_DEFAULT, leadAny: leadAny, days: FC_DAYS };
}
