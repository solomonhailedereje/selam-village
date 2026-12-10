/* Selam Village admin page: the restaurant floor (google-sheet/Floor.gs).
   Waiters take orders at the tables; the kitchen, bar and butcher counter each see their own dishes;
   two cashiers take payment (kitchen & bar / butcher); the barista and the owner keep the bar stock.
   Loaded before admin.js, which provides window.SelamAdmin (api, toast, …) and sends the events
   "admin:start" (signed in), "admin:view" (a tab was opened) and "admin:stop" (signed out). */
(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = t => A().L(t);
  const esc = v => A().esc(v);
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const money = n => `ETB ${fmt(n)}`;
  const round = n => Math.round(n * 100) / 100;
  // VAT on top of the menu prices (the server sends the rate)
  let vatRate = 0.15;
  const vatOf = n => round(n * vatRate), withVat = n => round(n + vatOf(n)), vatPct = () => Math.round(vatRate * 100);
  const sum = (list, f) => round(list.reduce((n, x) => n + (Number(f(x)) || 0), 0));
  const byNumber = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
  const group = (list, key) => list.reduce((o, x) => ((o[key(x)] = o[key(x)] || []).push(x), o), {});
  // Split bills: a round can be partly paid. leftOf = what is still to pay of a part ("Main" or "Butcher"); lineLeft = of one line
  const leftOf = (t, P) => Math.max(0, round((+t[P + " total"] || 0) - (+t[P + " paid"] || 0)));
  const lineLeft = l => Math.max(0, round(l.qty - (+l.paid || 0)));
  // dish names in the language chosen on this device
  const dish = x => (A().lang() === "am" ? x.am || x.en : x.en || x.am) || "";
  const qtyText = l => (l.kg ? `${fmt(l.qty)} ${L("kg")}` : `${l.qty} ×`);
  // An offer (on the house): "🎁 Selam → Hana"
  // …with the owner's answer: Not approved yet → Approved / Refused
  let offerSt = {}, offerSeen = null;
  const OFFER_CLS = { "Not approved yet": "wait", Approved: "ok", Refused: "no", Cancelled: "off" };
  const offerState = l => offerSt[l.offerId] || (l.offerId ? "Not approved yet" : "");
  const offerTag = l => (l.free ? ` <span class="offer-tag" title="${esc(L("Offer: not billed"))}">🎁 <span translate="no">${esc(l.free.by)} → ${esc(l.free.to)}</span>${offerState(l)
    ? ` · <b class="os-${OFFER_CLS[offerState(l)] || "wait"}">${esc(L(offerState(l)))}</b>` : ""}</span>` : "");
  let offerers = [];
  const short = code => String(code).replace(/^T-/, "");
  // Tables are named by room code and number ("H1-4"); shown as "Traditional hall 1 · 4"
  let layout = null, pays = [], telebirrOn = false, paySeen = null;
  const roomLabel = r => (A().lang() === "am" ? r.am || r.name : r.name);
  // Joined tables (a big group): { "H1-6": "H1-5" } — table 6 is part of table 5; one number, one bill
  let joins = {};
  const hostOf = label => joins[label] || label;
  const guestsOf = host => Object.keys(joins).filter(k => joins[k] === host).sort(byNumber);
  const roomOfLabel = label => { const i = String(label).lastIndexOf("-"); return i > 0 ? String(label).slice(0, i) : ""; };
  const numOf = label => String(label).slice(String(label).lastIndexOf("-") + 1);
  // "+ 6" for a guest table in the same room, "+ Outdoor 1 · 3" for one in another room
  const plusGuests = (host, name) => guestsOf(host).map(g => " + " + (roomOfLabel(g) === roomOfLabel(host) ? numOf(g) : name(g))).join("");
  const baseName = label => {
    if (label === "Counter") return L("Butcher counter · no table yet");
    const i = String(label).lastIndexOf("-");
    const r = layout && i > 0 && layout.rooms.find(x => x.code === String(label).slice(0, i));
    return r ? `${roomLabel(r)} · ${String(label).slice(i + 1)}` : `${L("Table")} ${label}`;
  };
  const tableName = label => baseName(label) + plusGuests(label, baseName);
  // "H1-4" -> the table number and its room, for the bar and kitchen tickets
  const tableParts = label => {
    const i = String(label).lastIndexOf("-");
    const r = layout && i > 0 && layout.rooms.find(x => x.code === String(label).slice(0, i));
    return r ? { no: String(label).slice(i + 1) + plusGuests(label, baseName).replace(/ /g, ""), room: roomLabel(r) } : { no: String(label), room: "" };
  };
  window.SelamFloor = { tableName: l => tableName(l) }; // for the other admin screens (offers)

  const CATS = { meat: "Ox & Goat", vegetarian: "Vegetarian", vegan: "Vegan (Fasting)", bar: "Bar & Coffee" };
  const STATION_NAMES = { kitchen: "Kitchen", bar: "Bar", butcher: "Butcher counter" };
  const REASONS = { Sale: "Sale", Delivery: "Delivery received", Count: "Count", Cancelled: "Cancelled" };
  const METHODS = ["Cash", "telebirr", "Card / bank"];
  const KG_CHOICES = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
  const FLOOR_VIEWS = ["waiter", "bar", "butcher", "kitchen", "cashier"];
  const ROLE_STATION = { kitchen: "kitchen", barista: "bar", butcher: "butcher" };

  let tickets = [], low = [], loadedAt = Date.now(), timer = null, seen = null, view = "", live = true, company = null;
  const role = () => (A().session() || {}).role;
  const me = () => (A().session() || {}).name;
  const isAdmin = () => role() === "admin";
  const isViewer = () => ["owner", "manager"].includes(role()); // look, don't touch
  const seesAll = () => isAdmin() || isViewer();
  const seesMoney = () => role() !== "manager";
  const myStation = () => ROLE_STATION[role()];
  const usesFloor = () => ["admin", "manager", "kitchen", "butcher", "waiter", "barista", "cashier", "meatcashier"].includes(role());
  const isManager = () => role() === "manager"; // sees everything, changes nothing, no money
  const ago = t => {
    const m = Math.max(0, (+t.ageMin || 0) + Math.round((Date.now() - loadedAt) / 60000));
    return m < 1 ? L("just now") : m < 60 ? `${m} ${L("min ago")}` : `${Math.floor(m / 60)} h ${m % 60} ${L("min ago")}`;
  };
  const replace = t => { const i = tickets.findIndex(x => x.Code === t.Code); if (i >= 0) tickets[i] = t; else tickets.unshift(t); };
  // don't redraw a list while someone is typing or choosing in it
  const busy = el => el && el.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);

  /* ================= Loading, sound, badges ================= */
  async function load() {
    if (!A() || !A().session() || !usesFloor()) return;
    let d;
    try { d = await A().api("listTable"); } catch (err) {
      live = false;
      $$("[data-live]").forEach(el => { el.textContent = L("Not updated: check the internet"); el.classList.add("bad"); });
      return;
    }
    tickets = d.tickets || []; low = d.low || []; if (d.vat != null) vatRate = d.vat / 100; loadedAt = Date.now(); live = true;
    if (d.layout) layout = d.layout;
    joins = d.joins || {};
    if (joins[$("#posTable").value]) $("#posTable").value = joins[$("#posTable").value]; // the chosen table was joined to another
    pays = d.pays || []; telebirrOn = !!d.telebirr; company = d.company || company;
    offerSt = d.offers || {};
    offerNews();
    payNews();
    $$("[data-live]").forEach(el => { el.textContent = `${L("Updated")} ${new Date().toTimeString().slice(0, 5)}`; el.classList.remove("bad"); });
    ring();
    badges();
    render();
  }

  // Sound: a station hears new orders for it; a waiter hears when their dishes are ready
  // "Traditional hall 1 · 5: Kitchen ready – 2 × Doro wat, Shiro"
  // Tibs (cook): cut at the butcher, cooked and made ready by the kitchen. On both screens; paid at the butcher cashier.
  const atStation = (l, st) => l.st === st || (st === "kitchen" && !!l.cook);
  const readyAt = (l, st) => (st === "butcher" ? l.st === st && !l.cook : atStation(l, st)); // what the waiter picks up there
  const readyText = (t, st) => `${tableName(t.Table)}: ${L(STATION_NAMES[st])} · ${L("Ready")} – ${t.items.filter(l => readyAt(l, st)).map(l => `${qtyText(l)} ${dish(l)}`).join(", ")}`;
  const readySince = {}; // ticket+station → when this screen first saw it Ready (for reminders)
  const iServed = new Set(); // ticket+station this waiter marked Served on this screen
  // Taken to the table by somebody else (the station pressed the button): the waiter's alert goes, with a quiet note
  function takenByOthers() {
    const gone = [];
    tickets.forEach(t => Object.keys(t.stations).forEach(s => {
      const k = t.Code + s;
      if (readySince[k] && t.stations[s] !== "Ready") {
        if (t.stations[s] === "Served" && !iServed.has(k)) gone.push(`${tableName(t.Table)}: ${L(STATION_NAMES[s])}`);
        delete readySince[k];
      }
    }));
    if (!gone.length) return;
    A().toast(`✓ ${L("Already taken to the table, no need to go:")} ${gone.join(" · ")}`);
    clearReadyNotes();
  }
  // The phone notifications go; the dishes still waiting are shown again quietly
  function clearReadyNotes() {
    const still = [];
    tickets.forEach(t => { if (t.Status !== "Cancelled" && t.Waiter === me()) Object.keys(t.stations).forEach(s => { if (t.stations[s] === "Ready") still.push(readyText(t, s)); }); });
    try {
      if (swReg && swReg.getNotifications) swReg.getNotifications({ tag: "selam-ready" }).then(ns => {
        ns.forEach(n => n.close());
        if (still.length && "Notification" in window && Notification.permission === "granted")
          swReg.showNotification(L("Ready to serve"), { body: still.join("\n"), tag: "selam-ready", silent: true, icon: "images/logo.png" });
      }).catch(() => {});
    } catch (_) {}
  }
  function ring() {
    if (role() === "waiter") takenByOthers();
    const keys = [], fresh = [];
    const st = myStation() || (role() === "meatcashier" ? "butcher" : "");
    tickets.forEach(t => {
      if (t.Status === "Cancelled") return;
      if (st && t.stations[st] === "New" && !(role() === "meatcashier" && t["Placed by"] === me())) keys.push(t.Code);
      if (role() === "waiter" && t.Waiter === me()) Object.keys(t.stations).forEach(s => {
        if (t.stations[s] !== "Ready") return;
        keys.push(t.Code + s);
        if (seen && !seen.has(t.Code + s)) fresh.push(readyText(t, s));
        if (!readySince[t.Code + s]) readySince[t.Code + s] = { at: Date.now(), reminded: 0 };
      });
    });
    // a counter order put on this waiter's table
    if (role() === "waiter") {
      const news = tickets.filter(t => t.Status !== "Cancelled" && t.Waiter === me() && t["Placed by"] && seen && !seen.has("ctr" + t.Code));
      if (news.length) { A().beep(); A().toast(`🔪 ${L("The butcher counter put an order on your table:")} ${news.map(t => t.Table === "Counter" ? L("no table yet: put it on the right table") : tableName(t.Table)).join(", ")}`); }
      tickets.forEach(t => { if (t["Placed by"]) keys.push("ctr" + t.Code); });
    }
    if (seen && st && keys.some(k => !seen.has(k))) {
      A().beep();
      A().toast(L(role() === "meatcashier" ? "New butcher order from a table: it is on your bill list." : "New order from a table!"));
    }
    if (fresh.length) alertWaiter(fresh, false);
    // Not picked up after 3 minutes: remind (up to 3 times)
    if (role() === "waiter") {
      const late = [];
      tickets.forEach(t => Object.keys(t.stations).forEach(s => {
        const r = readySince[t.Code + s];
        if (r && t.stations[s] === "Ready" && Date.now() - r.at > (r.reminded + 1) * 180000 && r.reminded < 3) { r.reminded++; late.push(readyText(t, s)); }
      }));
      if (late.length) alertWaiter(late, true);
    }
    seen = new Set([...(seen || []), ...keys]);
  }
  // Sound, vibration, a message on the screen and, when the page is in the background, a phone notification
  function alertWaiter(texts, reminder) {
    A().beep();
    try { navigator.vibrate && navigator.vibrate(reminder ? [300, 150, 300] : [400, 200, 400, 200, 400]); } catch (_) {}
    A().toast(`🔔 ${reminder ? L("Still waiting to be picked up:") + " " : ""}${texts.join(" · ")}`);
    if (!("Notification" in window) || Notification.permission !== "granted" || (!document.hidden && document.hasFocus())) return;
    const title = L(reminder ? "Still waiting to be picked up" : "Ready to serve"), opts = { body: texts.join("\n"), tag: "selam-ready", renotify: true, icon: "images/logo.png", vibrate: [400, 200, 400] };
    try {
      if (swReg) swReg.showNotification(title, opts);
      else new Notification(title, opts);
    } catch (_) {}
  }
  // Phones show notifications only through a service worker
  let swReg = null;
  function setupAlerts() {
    const btn = $("#alertsBtn");
    if (!btn) return;
    const supported = "Notification" in window;
    const paint = () => {
      btn.hidden = role() !== "waiter" || !supported || Notification.permission === "granted";
      btn.textContent = L(supported && Notification.permission === "denied" ? "Alerts are blocked in the browser settings" : "🔔 Turn on alerts");
      btn.disabled = supported && Notification.permission === "denied";
    };
    if (supported && "serviceWorker" in navigator && role() === "waiter") navigator.serviceWorker.register("admin-sw.js").then(r => { swReg = r; }).catch(() => {});
    paint();
    btn.onclick = async () => {
      try { await Notification.requestPermission(); } catch (_) {}
      paint();
      if (Notification.permission === "granted") { A().toast(L("Alerts are on. Keep this page open; you will be told when dishes are ready.")); A().beep(); }
    };
  }

  // Waiter: what is ready to take to the tables now
  function renderReadyNow() {
    const el = $("#readyNow");
    if (!el) return;
    const list = [];
    tickets.forEach(t => {
      if (t.Status === "Cancelled" || !(seesAll() || t.Waiter === me())) return;
      Object.keys(t.stations).forEach(st => { if (t.stations[st] === "Ready") list.push({ t, st }); });
    });
    el.hidden = !list.length;
    el.innerHTML = `<h3>🔔 ${L("Ready to serve")} <span class="n">${list.length}</span></h3>` + list.map(({ t, st }) => `
      <div class="ready-item" data-code="${esc(t.Code)}">
        <div><b translate="no">${esc(tableName(t.Table))}</b> <span class="pill fst-ready">${L(STATION_NAMES[st])}</span>
          <span class="small" translate="no">${esc(t.items.filter(l => readyAt(l, st)).map(l => `${qtyText(l)} ${dish(l)}`).join(", "))}</span>
          ${seesAll() ? `<span class="sub small" translate="no"> · ${esc(t.Waiter)}</span>` : ""}</div>
        ${role() === "waiter" || isAdmin() ? `<button type="button" class="btn btn-small" data-serve="${st}">${L("Served")} ✓</button>` : ""}
      </div>`).join("");
    el.querySelectorAll("[data-serve]").forEach(b => b.addEventListener("click", () => setStation(b, b.closest("[data-code]").dataset.code, b.dataset.serve, "Served")));
  }

  function badges() {
    const show = (sel, n) => { const b = $(sel); if (b) { b.hidden = !n; b.textContent = n; } };
    const open = tickets.filter(t => t.Status !== "Cancelled");
    show("#readyBadge", open.filter(t => (seesAll() || t.Waiter === me()) && Object.values(t.stations).includes("Ready")).length);
    show("#barBadge", open.filter(t => t.stations.bar === "New").length);
    show("#butcherBadge", open.filter(t => t.stations.butcher === "New").length);
    show("#cashBadge", Object.keys(group(open.filter(unpaid), t => t.Table)).length);
    const k = open.filter(t => t.stations.kitchen === "New").length;
    if ($("#kitchenTablesNote")) $("#kitchenTablesNote").textContent = k ? `${k} ${L("new")}` : "";
  }

  function render() {
    if (view === "waiter") { renderOpenTables(); renderPos(); }
    if (view === "bar") { board("bar", $("#barBoard")); renderBarLow(); }
    if (view === "butcher") board("butcher", $("#butcherBoard"));
    if (view === "kitchen" && (seesAll() || role() === "kitchen")) board("kitchen", $("#kitchenTables"));
    if (view === "cashier") renderBills();
  }

  /* ================= Map of the rooms (waiter's table picker, cashier, table setup preview) ================= */
  // tile(label) → { cls, html } or null (free); onClick(label) makes the tables buttons
  // Who looks after which room (set by the manager under Tables)
  // A table is served by the waiters set on the table itself, otherwise by those of its room (Team plan)
  const assignNow = () => (layout && layout.assign) || {};
  const roomTables = r => Array.from({ length: r.tables }, (_, i) => `${r.code}-${i + 1}`);
  const servedBy = (assign, r, t) => ((assign[t] || []).length ? assign[t] : assign[r.code] || []);
  const roomWaiters = (assign, r) => [...new Set([].concat(...roomTables(r).map(t => servedBy(assign, r, t))))];
  const myRooms = () => ((layout && layout.rooms) || []).filter(r => roomTables(r).some(t => servedBy(assignNow(), r, t).includes(me())));
  function floorMap(el, rooms, tile, onClick) {
    if (!rooms) { el.innerHTML = `<p class="none">${L("Loading…")}</p>`; return; }
    const who = assignNow(), waiter = role() === "waiter";
    el.innerHTML = rooms.filter(r => r.tables > 0).map(r => { const names = roomWaiters(who, r); return `<section class="room${waiter && names.includes(me()) ? " my-room" : ""}"><h3 translate="no">${esc(roomLabel(r))}${
      names.length ? ` <small class="room-waiters">👤 ${esc(names.join(", "))}</small>` : ""}</h3><div class="room-tables">` +
      Array.from({ length: r.tables }, (_, i) => {
        const label = `${r.code}-${i + 1}`, host = joins[label];
        const t = host ? { cls: "t-joined", html: `<small>⇢ ${esc(roomOfLabel(host) === r.code ? numOf(host) : host)}</small>` } : (tile && tile(label)) || {};
        const plus = !host && guestsOf(label).length ? `<small class="t-plus">${esc(plusGuests(label, x => x).replace(/ /g, ""))}</small>` : "";
        const mine = waiter && servedBy(who, r, label).includes(me()) ? " my-table" : "";
        return `<${onClick ? 'button type="button"' : "div"} class="tbl ${t.cls || "t-free"}${mine}" data-t="${esc(label)}"${host ? ` title="${esc(L("Joined to") + " " + tableName(host))}"` : ""}><b>${i + 1}</b>${plus}${t.html || ""}</${onClick ? "button" : "div"}>`;
      }).join("") + `</div></section>`; }).join("") || `<p class="none">${L("No tables yet.")}</p>`;
    if (onClick) el.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => onClick(hostOf(b.dataset.t))));
  }

  // "Payment received" for the cashiers, the admin and the waiter who showed the QR code
  function payNews() {
    const done = pays.filter(p => p.status === "Paid" || p.status === "Check amount");
    if (paySeen) done.filter(p => !paySeen.has(p.ref + p.status)).forEach(p => {
      if (!(["admin", "owner", "cashier", "meatcashier"].includes(role()) || p.waiter === me())) return;
      A().beep();
      A().toast(p.status === "Paid" ? `✓ ${L("Payment received")}: ${tableName(p.table)}${p.amount != null ? `, ${money(p.amount)}` : ""} (telebirr)`
        : `${L("Check the telebirr payment")}: ${tableName(p.table)}`, p.status !== "Paid");
    });
    paySeen = new Set([...(paySeen || []), ...done.map(p => p.ref + p.status)]);
  }
  const payOf = tb => pays.find(p => p.table === tb && ["Waiting", "Check amount"].includes(p.status));
  function payNote(tb) {
    const p = payOf(tb);
    return !p ? "" : p.status === "Waiting" ? `<span class="pill fst-new">${L("telebirr waiting")}</span>` : `<span class="pill st-cancelled">${L("Check the telebirr payment")}</span>`;
  }

  // telebirr at the table: the waiter shows the guest the bill as a QR code
  function tpayButton(tb, list) {
    if (!telebirrOn || !["waiter", "admin"].includes(role())) return payNote(tb);
    const due = sum(list, t => leftOf(t, "Main") + leftOf(t, "Butcher"));
    return due > 0 ? `${payNote(tb)}<button type="button" class="btn btn-small tpay-btn" data-tpay="${esc(tb)}">${L("Pay with telebirr")}</button>` : payNote(tb);
  }
  let tpayRef = null, tpayTimer = null;
  async function openTpay(table, picks) {
    $("#tpayTitle").textContent = `${L("Pay with telebirr")} · ${tableName(table)}`;
    $("#tpayTotal").textContent = L("Loading…");
    $("#tpayQr").hidden = true; $("#tpayLink").hidden = true; $("#tpayHelp").hidden = true;
    $("#tpayState").textContent = ""; $("#tpayState").className = "tpay-state";
    $("#tpayModal").showModal();
    try {
      const p = (await A().api("tablePayStart", picks ? { table, site: location.href, picks } : { table, site: location.href })).pay;
      tpayRef = p.ref;
      $("#tpayTotal").textContent = money(p.amount);
      $("#tpayQr").src = A().qrDataUrl(p.url, 4);
      $("#tpayLink").href = p.url;
      $("#tpayQr").hidden = false; $("#tpayLink").hidden = false; $("#tpayHelp").hidden = false;
      $("#tpayState").textContent = L("Waiting for the payment…");
      clearInterval(tpayTimer);
      tpayTimer = setInterval(checkTpay, 4000);
    } catch (err) {
      $("#tpayTotal").textContent = "";
      $("#tpayState").textContent = err.message;
      $("#tpayState").classList.add("bad");
    }
  }
  async function checkTpay() {
    if (!tpayRef || !$("#tpayModal").open) { clearInterval(tpayTimer); return; }
    let p;
    try { p = (await A().api("tablePayStatus", { ref: tpayRef })).pay; } catch (_) { return; }
    const end = (text, ok) => {
      clearInterval(tpayTimer);
      $("#tpayQr").hidden = true; $("#tpayLink").hidden = true; $("#tpayHelp").hidden = true;
      $("#tpayState").textContent = text;
      $("#tpayState").className = "tpay-state " + (ok ? "ok" : "bad");
      load();
    };
    if (p.status === "Paid") { paySeen = new Set([...(paySeen || []), p.ref + "Paid"]); A().beep(); end(`✓ ${L("Payment received")}`, true); }
    else if (p.status === "Check amount") end(L("The guest paid less than the bill. The cashier checks it."), false);
    else if (p.status === "Failed" || p.status === "Expired") end(L("The payment did not go through. Try again, or take cash."), false);
  }
  $("#tpayModal").addEventListener("close", () => { clearInterval(tpayTimer); tpayRef = null; });

  /* ================= Station boards: kitchen, bar, butcher ================= */
  function board(station, el) {
    if (!el || busy(el)) return;
    const open = tickets.filter(t => t.Status !== "Cancelled" && t.stations[station] && t.stations[station] !== "Served")
      .sort((a, b) => String(a.Received).localeCompare(String(b.Received)));
    const canAct = isAdmin() || myStation() === station;
    const cols = [["New", "New orders"], ["Ready", "Ready: waiting for the waiter"]];
    el.innerHTML = cols.map(([st, title]) => {
      const list = open.filter(t => t.stations[station] === st);
      return `<section class="kcol kcol-${st.toLowerCase()}"><h3>${L(title)} <span class="n">${list.length}</span></h3>
        ${list.map(t => stationCard(t, station, canAct)).join("") || `<p class="none">${L("Nothing here.")}</p>`}</section>`;
    }).join("");
    el.querySelectorAll("[data-st]").forEach(b => b.addEventListener("click", () => setStation(b, b.closest("[data-code]").dataset.code, station, b.dataset.st)));
  }

  function stationCard(t, station, canAct) {
    const st = t.stations[station];
    const lines = t.items.filter(l => atStation(l, station));
    // butcher: only tibs on this order: cut and hand to the kitchen (the kitchen makes them ready for the waiter)
    const toKitchen = station === "butcher" && lines.every(l => l.cook);
    const act = !canAct ? "" : st === "New" && toKitchen ? `<button type="button" class="btn" data-st="Served">${L("Cut, sent to the kitchen")} ✓</button>`
      : st === "New" ? `<button type="button" class="btn" data-st="Ready">${L("Ready")}</button>`
      : `<button type="button" class="btn btn-ghost" data-st="Served" title="${esc(L("Press when the dishes have left the kitchen, also when another waiter took them to the table: the waiter's alert goes away."))}">${L("Taken to the table")} ✓</button>`;
    return `<article class="kcard k-${st === "New" ? "new" : "ready"}" data-code="${esc(t.Code)}">
      <header><span class="ktable" translate="no"><span class="tno"><small>${L("Table")}</small>${esc(tableParts(t.Table).no)}</span><span class="troom">${esc(tableParts(t.Table).room)}</span></span><time>${ago(t)}</time></header>
      <ul class="kitems">${lines.map(l => `<li><b>${esc(qtyText(l))}</b> <span translate="no">${esc(dish(l))}</span>${l.note ? ` <em class="lnote" translate="no">${esc(l.note)}</em>` : ""}${l.free ? ` <span class="offer-tag">🎁</span>` : ""}${l.cook ? ` <span class="pill">${station === "butcher" ? "→ " + L("Kitchen") : "🔪 " + L("Butcher counter")}</span>` : ""}</li>`).join("")}</ul>
      ${t.Notes ? `<p class="knotes">📝 <span translate="no">${esc(t.Notes)}</span></p>` : ""}
      <p class="kwho">${t.Table === "Counter" ? `🔪 ${L(t.Status === "Paid" ? "Take away" : "No table yet")} · ${esc(t.Status === "Paid" ? t["Placed by"] : t.Waiter)}` : `${L("Waiter")}: <span translate="no">${esc(t.Waiter)}</span>${t["Placed by"] ? ` · 🔪 ${L("counter")}` : ""}`}</p>
      <div class="kact">${act}</div>
    </article>`;
  }

  async function setStation(btn, code, station, status) {
    btn.disabled = true;
    if (status === "Served") iServed.add(code + station);
    try {
      const d = await A().api("setStation", { code, station, status });
      replace(d.ticket);
      if (status === "Served" && role() === "waiter") { delete readySince[code + station]; clearReadyNotes(); }
      badges();
      render();
    } catch (err) { A().toast(err.message, true); btn.disabled = false; }
  }

  function renderBarLow() {
    const el = $("#barLow");
    const mine = low.filter(s => !s.store || s.store === "bar"); // only the bar's own shelf
    el.hidden = !mine.length;
    el.innerHTML = mine.length ? `${L("Running low:")} ${mine.map(s => `<b>${esc(s.name)}</b> (${fmt(s.inStock)}${s.unit ? " " + esc(s.unit) : ""})`).join(", ")}` : "";
  }

  /* ================= Take orders (waiter) ================= */
  // On a phone the basket is far below the dishes: a bar at the bottom shows what is in it and goes there in one tap
  let basketSeen = false;
  const stickyBar = () => { $("#posSticky").hidden = !cart.length || basketSeen || $(".view[data-view=waiter]").hidden; };
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(es => { basketSeen = es[0].isIntersecting; stickyBar(); }).observe($("#posSend")); // hidden once "Send order" itself is on the screen
  }
  $("#posSticky").addEventListener("click", () => {
    $(".pos-basket").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  addEventListener("admin:view", stickyBar);
  let fmenu = null, menuAt = 0, cart = [], posCat = "", posMine = true, noPrice = [];

  async function loadFloorMenu(force) {
    if (fmenu && !force && Date.now() - menuAt < 30000) { renderPos(); return; }
    try {
      const d = await A().api("floorMenu");
      fmenu = d.menu; offerers = d.offerers || []; noPrice = d.noPrice || [];
      menuAt = Date.now();
      renderPos();
    } catch (err) { $("#posItems").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }

  function renderPos() {
    if (!fmenu) return;
    // dishes left out because nobody wrote their price yet: said plainly, so the list never looks broken
    const np = $("#posNoPrice");
    if (np) {
      np.hidden = !noPrice.length;
      np.innerHTML = noPrice.length ? `⚠ ${esc(L("Not on this list yet (no price):"))} <span translate="no">${esc(noPrice.slice(0, 8).join(", "))}${noPrice.length > 8 ? ` +${noPrice.length - 8}` : ""}</span>. ${esc(L("The admin or the general manager writes the price on Dishes."))}` : "";
    }
    const cats = Object.keys(CATS).filter(c => fmenu.some(i => i.cat === c));
    if (!cats.includes(posCat)) posCat = cats[0] || "";
    const q = $("#posSearch").value.trim().toLowerCase();
    $("#posCats").innerHTML = cats.map(c => `<button type="button" data-c="${c}" class="${c === posCat && !q ? "active" : ""}">${L(CATS[c])}</button>`).join("");
    $$("#posCats button").forEach(b => b.addEventListener("click", () => { posCat = b.dataset.c; $("#posSearch").value = ""; renderPos(); }));
    const list = fmenu.filter(i => (q ? `${i.en} ${i.am}`.toLowerCase().includes(q) : i.cat === posCat));
    $("#posItems").innerHTML = list.map(i => {
      const inCart = sum(cart.filter(c => c.id === i.id), c => c.qty);
      const out = i.left != null && i.left <= 0;
      return `<button type="button" class="pos-item${inCart ? " in" : ""}${out ? " out" : ""}" data-id="${esc(i.id)}">
        <span class="pn" translate="no">${esc(dish(i))}</span>
        <span class="pp">${money(i.price)}${i.byKg ? ` / ${L("kg")}` : ""}</span>
        ${i.left != null ? `<span class="pl">${out ? L("none left") : `${fmt(i.left)} ${L("left")}`}</span>` : ""}
        ${i.left == null && (i.lowOn || []).length ? `<span class="pl">${L("Low")}: <span translate="no">${esc(i.lowOn.join(", "))}</span></span>` : ""}
        ${inCart ? `<span class="pc">${i.byKg ? `${fmt(inCart)} ${L("kg")}` : inCart}</span>` : ""}
      </button>`;
    }).join("") || `<p class="none">${L(fmenu.length ? "No dishes found." : "No dishes have a price yet. The owner sets prices in Menu & photos.")}</p>`;
    $$("#posItems .pos-item").forEach(b => b.addEventListener("click", () => {
      const it = fmenu.find(i => i.id === b.dataset.id);
      if (it.left != null && it.left <= 0 && !confirm(L("The stock shows none left. Add it anyway?"))) return;
      if (it.byKg) openKg(it); else addToCart(it, 1);
    }));
    renderCart();
  }

  function addToCart(it, qty) {
    const line = cart.find(c => c.id === it.id && !c.note && !c.free);
    if (line) line.qty = round(line.qty + qty); else cart.push({ id: it.id, qty, note: "" });
    renderPos();
  }

  function renderCart() {
    const table = $("#posTable").value.trim();
    $("#posTableLabel").textContent = table ? `· ${tableName(table)}` : "";
    $("#posTablePick").textContent = table ? tableName(table) : L("Choose table");
    $("#posTablePick").classList.toggle("chosen", !!table);
    const item = id => fmenu && fmenu.find(i => i.id === id);
    cart = cart.filter(c => c.qty > 0 && item(c.id));
    $("#posBasket").innerHTML = cart.map((c, i) => {
      const it = item(c.id);
      return `<li data-i="${i}" class="${c.free ? "is-offer" : ""}">
        <span class="bq"><button type="button" data-d="-1" aria-label="Less">−</button><b>${it.byKg ? `${fmt(c.qty)} ${L("kg")}` : c.qty}</b><button type="button" data-d="1" aria-label="More">+</button></span>
        <span class="bn"><span translate="no">${esc(dish(it))}</span>${c.note ? ` <em class="lnote" translate="no">${esc(c.note)}</em>` : ""}${offerTag(c)}
          <button type="button" class="link small" data-note>${L(c.note ? "Change note" : "Add note")}</button></span>
        <button type="button" class="offer-btn${c.free ? " on" : ""}" data-offer title="${esc(L("Offered by the owner (not billed)"))}" aria-label="${esc(L("Offered by the owner (not billed)"))}">🎁</button>
        <b class="bs">${c.free ? `<s>${fmt(round(c.qty * it.price))}</s> 0` : fmt(round(c.qty * it.price))}</b>
      </li>`;
    }).join("") || `<li class="none">${L("Tap dishes to add them.")}</li>`;
    $("#posTotal").textContent = money(sum(cart, c => (c.free ? 0 : c.qty * item(c.id).price)));
    $("#posSend").disabled = !cart.length;
    const count = sum(cart, c => (item(c.id).byKg ? 1 : c.qty));
    $("#posStickyN").textContent = `${count} ${L(count === 1 ? "item" : "items")}`;
    $("#posStickyT").textContent = $("#posTotal").textContent;
    stickyBar();
    $$("#posBasket li[data-i]").forEach(li => {
      const c = cart[+li.dataset.i], step = item(c.id).byKg ? 0.5 : 1;
      li.querySelectorAll("[data-d]").forEach(b => b.addEventListener("click", () => { c.qty = round(c.qty + step * +b.dataset.d); renderPos(); }));
      li.querySelector("[data-offer]").addEventListener("click", () => openOffer(c));
      li.querySelector("[data-note]").addEventListener("click", () => {
        const n = prompt(L("Note for this dish (for example: no pepper, well done):"), c.note);
        if (n !== null) { c.note = n.trim().slice(0, 80); renderPos(); }
      });
    });
  }

  // Offer (on the house): who offers it (the owner) and to whom. The line is then not billed.
  let offerLine = null;
  const offerForm = $("#offerForm");
  function openOffer(c) {
    offerLine = c;
    const f = offerForm.elements;
    const names = offerers.length ? offerers : ["Owner"];
    f.by.innerHTML = names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("") + `<option value="__other">${esc(L("Someone else…"))}</option>`;
    const by = c.free ? c.free.by : names[0];
    f.by.value = names.includes(by) ? by : "__other";
    f.byOther.value = names.includes(by) ? "" : by;
    $("#offerOther").hidden = f.by.value !== "__other";
    f.to.value = c.free ? c.free.to : "";
    $("#offerRemove").hidden = !c.free;
    const it = fmenu.find(i => i.id === c.id);
    $("#offerWhat").textContent = `${it.byKg ? `${fmt(c.qty)} ${L("kg")}` : `${c.qty} ×`} ${dish(it)} · ${money(round(c.qty * it.price))}`;
    $("#offerMsg").textContent = "";
    $("#offerModal").showModal();
    setTimeout(() => f.to.focus(), 50);
  }
  offerForm.elements.by.addEventListener("change", () => { $("#offerOther").hidden = offerForm.elements.by.value !== "__other"; });
  offerForm.addEventListener("submit", e => {
    e.preventDefault();
    const f = offerForm.elements;
    const by = (f.by.value === "__other" ? f.byOther.value : f.by.value).trim(), to = f.to.value.trim();
    if (!by) { $("#offerMsg").textContent = L("Write who offers it."); return; }
    if (!to) { $("#offerMsg").textContent = L("Write the name of the person it is offered to."); return; }
    offerLine.free = { by: by.slice(0, 60), to: to.slice(0, 60) };
    $("#offerModal").close();
    renderPos();
  });
  $("#offerRemove").addEventListener("click", () => { delete offerLine.free; $("#offerModal").close(); renderPos(); });

  // Weight for dishes sold by the kilo: 0.5 kg steps
  let kgItem = null, kgVal = 1;
  function openKg(it) {
    kgItem = it; kgVal = 1;
    $("#kgTitle").textContent = dish(it);
    paintKg();
    $("#kgModal").showModal();
  }
  function paintKg() {
    $("#kgChoices").innerHTML = KG_CHOICES.map(k => `<button type="button" data-kg="${k}" class="${k === kgVal ? "active" : ""}">${fmt(k)} ${L("kg")}</button>`).join("");
    $$("#kgChoices [data-kg]").forEach(b => b.addEventListener("click", () => { kgVal = +b.dataset.kg; paintKg(); }));
    $("#kgValue").textContent = `${fmt(kgVal)} ${L("kg")}`;
    $("#kgPrice").textContent = money(round(kgVal * kgItem.price));
  }
  $("#kgLess").addEventListener("click", () => { kgVal = Math.max(0.5, round(kgVal - 0.5)); paintKg(); });
  $("#kgMore").addEventListener("click", () => { kgVal = Math.min(30, round(kgVal + 0.5)); paintKg(); });
  $("#kgAdd").addEventListener("click", () => { addToCart(kgItem, kgVal); $("#kgModal").close(); });

  $("#posSearch").addEventListener("input", () => renderPos());
  // Choose the table on the map of the rooms
  $("#posTablePick").addEventListener("click", () => {
    const tile = label => {
      const open = tickets.filter(t => t.Status === "Open" && t.Table === label);
      return open.length ? { cls: open.some(t => t.Waiter === me()) ? "t-mine" : "t-owes", html: `<small>${esc(open[0].Waiter)}</small>` } : null;
    };
    const pick = label => { $("#posTable").value = label; $("#tableModal").close(); renderCart(); };
    joinMode(false);
    const all = layout && layout.rooms, mine = role() === "waiter" ? myRooms() : [];
    // A waiter with rooms of their own: those first, the others folded away (to stand in for a colleague)
    if (all && mine.length && mine.length < all.length) {
      $("#tableMap").innerHTML = `<p class="sub small">${L("Your rooms")}</p><div id="tableMapMine"></div>
        <details class="other-rooms"><summary>${L("Other rooms")}</summary><div id="tableMapOther"></div></details>`;
      floorMap($("#tableMapMine"), mine, tile, pick);
      floorMap($("#tableMapOther"), all.filter(r => !mine.includes(r)), tile, pick);
    } else floorMap($("#tableMap"), all, tile, pick);
    $("#tableModal").showModal();
  });
  $$("#posMine button").forEach(b => b.addEventListener("click", () => {
    posMine = b.dataset.mine === "1";
    $$("#posMine button").forEach(x => x.classList.toggle("active", x === b));
    renderOpenTables();
  }));

  $("#posSend").addEventListener("click", async () => {
    const table = $("#posTable").value.trim();
    if (!table) { A().toast(L("Choose the table first."), true); $("#posTablePick").click(); return; }
    const btn = $("#posSend");
    btn.disabled = true;
    btn.textContent = L("Sending…");
    try {
      const d = await A().api("placeTable", { table, notes: $("#posNotes").value.trim(), items: cart.map(c => ({ id: c.id, qty: c.qty, note: c.note, free: c.free || undefined })) });
      replace(d.ticket);
      seen = new Set([...(seen || []), d.ticket.Code]);
      cart = [];
      $("#posNotes").value = "";
      A().toast(`${L("Sent")}: ${tableName(table)}`);
      badges();
      renderOpenTables();
      loadFloorMenu(true); // stock left changes
    } catch (err) { A().toast(err.message, true); }
    btn.textContent = L("Send order");
    renderCart();
  });

  const canCancel = t => t.Status === "Open" && !(+t["Main paid"] > 0) && !(+t["Butcher paid"] > 0) && (isAdmin() ||
    (role() === "waiter" && t.Waiter === me() && Object.values(t.stations).every(s => s === "New") && (+t.ageMin + (Date.now() - loadedAt) / 60000) <= 10));

  // the waiter of the order (or the admin) puts it on another table; a counter order waiting for its table gets one
  const canMove = t => t.Status === "Open" && (isAdmin() || (role() === "waiter" && t.Waiter === me()));
  function openMove(code) {
    const t = tickets.find(x => x.Code === code);
    if (!t || !layout) return;
    $("#moveTitle").textContent = `${L(t.Table === "Counter" ? "Put it on a table" : "Move to another table")} · ${short(t.Code)}`;
    $("#moveWhat").textContent = t.items.map(l => `${qtyText(l)} ${dish(l)}`).join(", ");
    $("#moveTable").innerHTML = `<option value="">${L("Choose the table")}</option>` + layout.rooms.map(r => `<optgroup label="${esc(roomLabel(r))}">${
      Array.from({ length: r.tables }, (_, i) => `${r.code}-${i + 1}`).filter(l => l !== t.Table).map(l => `<option value="${esc(l)}">${esc(tableName(l))}</option>`).join("")}</optgroup>`).join("");
    $("#moveMsg").textContent = "";
    $("#moveModal").dataset.code = code;
    $("#moveModal").showModal();
  }
  $("#moveForm").addEventListener("submit", async e => {
    e.preventDefault();
    const table = $("#moveTable").value, code = $("#moveModal").dataset.code;
    if (!table) { $("#moveMsg").textContent = L("Choose the table"); return; }
    try {
      replace((await A().api("moveTicket", { code, table })).ticket);
      $("#moveModal").close();
      badges(); render();
      A().toast(`${L("Now on")} ${tableName(table)}`);
    } catch (err) { $("#moveMsg").textContent = err.message; }
  });

  function stationPill(t, st) {
    const s = t.stations[st];
    if (s === "Ready") return `<button type="button" class="btn btn-small" data-serve="${st}">${L(STATION_NAMES[st])}: ${L("Ready")} · ${L("Served")} ✓</button>`;
    return `<span class="pill fst-${s.toLowerCase()}">${L(STATION_NAMES[st])}: ${L(s === "New" ? "Preparing" : s)}</span>`;
  }

  function renderMyRooms() {
    const el = $("#myRooms");
    if (!el) return;
    const mine = role() === "waiter" ? myRooms() : [];
    el.hidden = !mine.length;
    el.innerHTML = `${L("Your rooms")}: ${mine.map(r => `<b translate="no">${esc(roomLabel(r))}</b>`).join(", ")}`;
  }
  function renderTableChips() {
    renderMyRooms();
    const tables = [...new Set(tickets.filter(t => t.Status === "Open" && (!posMine || t.Waiter === me())).map(t => t.Table))].sort(byNumber);
    $("#posTables").innerHTML = tables.map(tb => `<button type="button" data-t="${esc(tb)}" translate="no">${esc(tableName(tb))}</button>`).join("");
    $$("#posTables button").forEach(b => b.addEventListener("click", () => { $("#posTable").value = b.dataset.t; renderCart(); }));
  }

  // The waiter hears when the owner approves or refuses one of their offers
  function offerNews() {
    const mine = [];
    tickets.forEach(t => { if (t.Waiter === me()) t.items.forEach(l => { if (l.offerId && offerSt[l.offerId]) mine.push({ t, l, st: offerSt[l.offerId] }); }); });
    if (offerSeen) mine.filter(x => ["Approved", "Refused"].includes(x.st) && offerSeen[x.l.offerId] !== x.st).forEach(x => {
      A().beep();
      A().toast(`🎁 ${L(x.st === "Approved" ? "The owner approved the offer:" : "The owner refused the offer:")} ${qtyText(x.l)} ${dish(x.l)} → ${x.l.free.to}`, x.st === "Refused");
    });
    offerSeen = {};
    mine.forEach(x => { offerSeen[x.l.offerId] = x.st; });
  }
  // Waiter: their offers of the last day, with the owner's answer (also when the whole round was an offer)
  function renderMyOffers() {
    const el = $("#myOffers");
    if (!el) return;
    const list = [];
    tickets.forEach(t => { if (t.Status !== "Cancelled" && (seesAll() || t.Waiter === me())) t.items.forEach(l => { if (l.free) list.push({ t, l }); }); });
    el.hidden = !list.length;
    el.innerHTML = `<h3>🎁 ${L(seesAll() ? "Offers today" : "My offers")}</h3><ul class="kitems small">` + list.map(({ t, l }) =>
      `<li><b translate="no">${esc(tableName(t.Table))}</b> · ${esc(qtyText(l))} <span translate="no">${esc(dish(l))}</span>${offerTag(l)}</li>`).join("") + `</ul>`;
  }
  function renderOpenTables() {
    renderTableChips();
    renderReadyNow();
    renderMyOffers();
    const el = $("#openTables");
    const open = tickets.filter(t => t.Status === "Open" && (!posMine || t.Waiter === me()));
    const byTable = group(open, t => t.Table);
    el.innerHTML = Object.keys(byTable).sort(byNumber).map(tb => {
      const list = byTable[tb].slice().sort((a, b) => String(a.Received).localeCompare(String(b.Received)));
      const total = withVat(sum(list, t => +t["Main total"] + +t["Butcher total"]));
      const paid = withVat(sum(list, t => (+t["Main paid"] || 0) + (+t["Butcher paid"] || 0)));
      const pay = !seesMoney() ? (list.every(t => t.Status === "Paid") ? `<span class="ok">${L("paid")}</span>` : "")
        : `<b>${money(total)}</b>${paid ? `<span class="ok">${L("paid")} ${money(paid)}</span>` : ""}`;
      return `<article class="card tcard">
        <header><h3 translate="no">${esc(tableName(tb))}</h3>${pay}${tpayButton(tb, list)}${["waiter", "admin"].includes(role()) && sum(list, t => leftOf(t, "Main") + leftOf(t, "Butcher")) > 0
          ? `<button type="button" class="link small" data-split-bill="${esc(tb)}">✂ ${L("Split the bill")}</button>` : ""}${joinButtons(tb)}</header>
        ${list.map(t => `<div class="tround${t["Placed by"] ? " t-counter" : ""}" data-code="${esc(t.Code)}">
          ${t["Placed by"] ? `<p class="counter-tag">🔪 ${L("Ordered at the butcher counter by")} <b translate="no">${esc(t["Placed by"])}</b>${+t["Butcher paid"] > 0 && !(leftOf(t, "Butcher") > 0) ? ` · ${L("already paid")}` : ` · ${L("on this bill: you look after it")}`}</p>` : ""}
          <div class="tmeta"><span class="kcode small">${esc(short(t.Code))}</span> · <time>${ago(t)}</time> · <span translate="no">${esc(t.Waiter)}</span></div>
          <ul class="kitems small">${t.items.map(l => `<li class="${+l.paid && !lineLeft(l) ? "is-paid" : ""}"><b>${esc(qtyText(l))}</b> <span translate="no">${esc(dish(l))}</span>${offerTag(l)}${
            +l.paid > 0 && !l.free ? ` <span class="ok small">✓ ${L("paid")}${lineLeft(l) ? ` ${fmt(l.paid)}/${fmt(l.qty)}` : ""}</span>` : ""}</li>`).join("")}</ul>
          <div class="tst">${Object.keys(t.stations).map(st => stationPill(t, st)).join("")}
            ${canMove(t) ? `<button type="button" class="${t.Table === "Counter" ? "btn btn-small" : "link small"}" data-move>${L(t.Table === "Counter" ? "Put it on a table" : "Move to another table")}</button>` : ""}
            ${canCancel(t) ? `<button type="button" class="link danger small" data-cancel>${L("Cancel order")}</button>` : ""}</div>
        </div>`).join("")}
      </article>`;
    }).join("") || `<p class="none">${L("No open tables.")}</p>`;
    el.querySelectorAll("[data-tpay]").forEach(b => b.addEventListener("click", () => openTpay(b.dataset.tpay)));
    el.querySelectorAll("[data-split-bill]").forEach(b => b.addEventListener("click", () => openSplit(b.dataset.splitBill)));
    wireJoin(el);
    el.querySelectorAll("[data-serve]").forEach(b => b.addEventListener("click", () => setStation(b, b.closest("[data-code]").dataset.code, b.dataset.serve, "Served")));
    el.querySelectorAll("[data-move]").forEach(b => b.addEventListener("click", () => openMove(b.closest("[data-code]").dataset.code)));
    el.querySelectorAll("[data-cancel]").forEach(b => b.addEventListener("click", async () => {
      const code = b.closest("[data-code]").dataset.code;
      // the latest state first: once the kitchen or the bar pressed Ready, the waiter can no longer cancel
      b.disabled = true;
      await load();
      const fresh = tickets.find(x => x.Code === code);
      if (!isAdmin() && (!fresh || !canCancel(fresh))) {
        A().toast(L(fresh && Object.values(fresh.stations).some(s => s !== "New")
          ? "The kitchen or the bar already pressed Ready: this order can no longer be cancelled. Ask the admin."
          : "This order can no longer be cancelled. Ask the admin."), true);
        renderOpenTables(); return;
      }
      b.disabled = false;
      const reason = prompt(L("Cancel this order? Write why (for example: wrong table, customer left):"), "");
      if (reason === null) return;
      b.disabled = true;
      try { replace((await A().api("cancelTable", { code, reason })).ticket); badges(); renderOpenTables(); loadFloorMenu(true); }
      catch (err) { A().toast(err.message, true); b.disabled = false; }
    }));
  }

  /* ================= Cashier ================= */
  let part = "main";
  const methodOf = {}; // table → payment method chosen
  const myPart = () => (role() === "meatcashier" ? "butcher" : role() === "cashier" ? "main" : part);
  const P = () => (myPart() === "butcher" ? "Butcher" : "Main");
  function unpaid(t) {
    if (t.Status !== "Open") return false;
    if (["admin", "owner", "cashier", "meatcashier"].includes(role())) return +t[P() + " total"] > 0 && leftOf(t, P()) > 0.004;
    return false;
  }
  const partLines = t => t.items.filter(l => (myPart() === "butcher" ? l.st === "butcher" : l.st !== "butcher"));
  // the same dish over several rounds is shown once on the bill
  function mergeLines(lines) {
    const m = {};
    lines.forEach(l => {
      const k = l.id + (l.kg ? "kg" : "") + (l.free ? "|offer|" + l.free.by + "|" + l.free.to : "");
      if (!m[k]) m[k] = Object.assign({}, l, { qty: 0, sum: 0 });
      m[k].qty = round(m[k].qty + l.qty); m[k].sum = round(m[k].sum + l.sum);
    });
    return Object.values(m);
  }

  $$("#cashPart button").forEach(b => b.addEventListener("click", () => { part = b.dataset.part; renderBills(); }));

  function renderBills() {
    const el = $("#bills");
    if (busy(el)) return;
    $("#cashPart").hidden = !(isAdmin() || role() === "owner");
    $$("#cashPart button").forEach(b => b.classList.toggle("active", b.dataset.part === myPart()));
    $("#cashWhat").textContent = L(myPart() === "butcher" ? "Butcher dishes: raw meat and tibs, sold by the kilo." : "Everything except the butcher dishes: kitchen, bar and drinks.");
    const byTable = group(tickets.filter(unpaid), t => t.Table);
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    floorMap($("#cashMap"), layout && layout.rooms, label => {
      const owing = byTable[label];
      if (owing) {
        const waiting = pays.some(p => p.table === label && p.status === "Waiting");
        return { cls: waiting ? "t-waiting" : "t-owes", html: `<small>${fmt(withVat(sum(owing, t => leftOf(t, P()))))}</small>` };
      }
      if (tickets.some(t => t.Table === label && t.Status === "Paid" && String(t.Received).slice(0, 10) === today)) return { cls: "t-paid", html: "<small>✓</small>" };
      return null;
    }, label => openBill(label, byTable[label]));
    el.innerHTML = Object.keys(byTable).sort(byNumber).map(tb => billHtml(tb, byTable[tb])).join("") || `<p class="none">${L("No bills waiting.")}</p>`;
    el.querySelectorAll(".bill").forEach(card => wireBill(card, byTable[card.dataset.table]));
    renderPaid();
  }
  // Tap a table on the map: its bill opens at once (what was ordered, the VAT, what to pay)
  function openBill(tb, list) {
    if (!list || !list.length) {
      const paidToday = tickets.some(t => t.Table === tb && t.Status === "Paid");
      A().toast(`${tableName(tb)}: ${L(paidToday ? "already paid ✓" : "nothing to pay")}`);
      return;
    }
    $("#billBody").innerHTML = billHtml(tb, list);
    wireBill($("#billBody .bill"), list);
    $("#billModal").showModal();
  }
  /* ---- Split bill: the lines still to pay, merged by dish; a guest pays some of them ---- */
  const splitOn = {}, splitSel = {};
  const inMine = l => (myPart() === "butcher" ? l.st === "butcher" : l.st !== "butcher");
  const lineKey = l => l.id + (l.kg ? "kg" : "") + (l.free ? "|offer|" + l.free.by + "|" + l.free.to : "");
  function leftGroups(list, filter) {
    const m = {};
    list.forEach(t => t.items.forEach((l, i) => {
      const left = lineLeft(l);
      if (!filter(l) || !(left > 0)) return;
      const k = lineKey(l);
      m[k] = m[k] || { key: k, l, left: 0, parts: [] };
      m[k].left = round(m[k].left + left); m[k].parts.push({ code: t.Code, i, left });
    }));
    return Object.values(m);
  }
  // the chosen quantities → { code, i, qty } per round line (oldest round first)
  function picksOf(sel, groups) {
    const out = [];
    groups.forEach(g => {
      let q = Math.min(+sel[g.key] || 0, g.left);
      g.parts.forEach(e => { if (q <= 0) return; const take = Math.min(q, e.left); out.push({ code: e.code, i: e.i, qty: take }); q = round(q - take); });
    });
    return out;
  }
  const selSub = (sel, groups) => round(groups.reduce((n, g) => n + (g.l.free ? 0 : Math.min(+sel[g.key] || 0, g.left) * g.l.price), 0));
  const stepOf = l => (l.kg ? 0.5 : 1);
  function splitRows(sel, groups) {
    return groups.map(g => {
      const q = Math.min(+sel[g.key] || 0, g.left);
      return `<tr data-key="${esc(g.key)}" class="${q ? "is-picked" : ""}${g.l.free ? " offer-line" : ""}"><td class="split-step"><button type="button" data-d="-1" aria-label="${esc(L("Less"))}"${q ? "" : " disabled"}>−</button><b>${fmt(q)}</b><button type="button" data-d="1" aria-label="${esc(L("More"))}"${q >= g.left ? " disabled" : ""}>+</button>
        <small>/ ${fmt(g.left)}${g.l.kg ? " kg" : ""}</small></td><td><span translate="no">${esc(dish(g.l))}</span>${offerTag(g.l)}</td><td class="num">${g.l.free ? "0" : fmt(q * g.l.price)}</td></tr>`;
    }).join("");
  }
  function wireSplitRows(root, sel, groups, redraw) {
    root.querySelectorAll("tr[data-key] [data-d]").forEach(b => b.addEventListener("click", () => {
      const g = groups.find(x => x.key === b.closest("tr").dataset.key);
      sel[g.key] = Math.max(0, Math.min(g.left, round((+sel[g.key] || 0) + stepOf(g.l) * +b.dataset.d)));
      redraw();
    }));
  }
  function billHtml(tb, list) {
    const groups = leftGroups(list, inMine);
    const lines = groups.map(g => Object.assign({}, g.l, { qty: g.left, sum: g.l.free ? 0 : round(g.left * g.l.price) }));
    const sub = sum(list, t => leftOf(t, P()));
    const paidBefore = sum(list, t => +t[P() + " paid"] || 0);
    const m = methodOf[tb] || "Cash";
    if (splitOn[tb]) {
      const sel = splitSel[tb] = splitSel[tb] || {}, now = selSub(sel, groups);
      return `<article class="card bill is-split" data-table="${esc(tb)}">
        <header><h3 translate="no">${esc(tableName(tb))}</h3>${payNote(tb)}<span class="sub">✂ ${L("Split the bill: choose what this guest pays")}</span></header>
        <table class="bill-lines split-lines">${splitRows(sel, groups)}</table>
        <div class="bill-sub"><span>${L("This guest")}</span><span>${money(now)}</span></div>
        <div class="bill-sub"><span>${L("VAT")} ${vatPct()}%</span><span>${money(vatOf(now))}</span></div>
        <div class="bill-total"><span>${L("This guest pays")}</span><b>${money(withVat(now))}</b></div>
        <p class="sub small">${L("Left on the table after this")}: ${money(withVat(round(sub - now)))}</p>
        <div class="seg pay-method" role="group" aria-label="Payment">${METHODS.map(x => `<button type="button" data-m="${x}" class="${x === m ? "active" : ""}">${L(x)}</button>`).join("")}</div>
        <div class="kact"><button type="button" class="btn" data-pay${now > 0 || groups.some(g => g.l.free && sel[g.key]) ? "" : " disabled"}>${L("Paid")}</button><button type="button" class="link" data-print>${L("Print bill")}</button>
          <button type="button" class="link" data-split-off>${L("Pay everything instead")}</button></div>
      </article>`;
    }
    return `<article class="card bill" data-table="${esc(tb)}">
        <header><h3 translate="no">${esc(tableName(tb))}</h3>${payNote(tb)}
          <span class="sub"><span translate="no">${[...new Set(list.map(t => t.Waiter))].map(esc).join(", ")}</span> · ${list.length} ${L(list.length === 1 ? "round" : "rounds")} · ${ago(list[list.length - 1])}</span></header>
        <table class="bill-lines">${lines.map(l => `<tr${l.free ? ' class="offer-line"' : ""}><td>${esc(qtyText(l))}</td><td><span translate="no">${esc(dish(l))}</span>${offerTag(l)}</td><td class="num">${l.free ? `${esc(L("Offer"))} · 0` : fmt(l.sum)}</td></tr>`).join("")}</table>
        ${paidBefore > 0 ? `<div class="bill-sub bill-paid"><span>✓ ${L("Already paid")}</span><span>${money(withVat(paidBefore))}</span></div>` : ""}
        <div class="bill-sub"><span>${L(paidBefore > 0 ? "Still to pay" : "Subtotal")}</span><span>${money(sub)}</span></div>
        <div class="bill-sub"><span>${L("VAT")} ${vatPct()}%</span><span>${money(vatOf(sub))}</span></div>
        <div class="bill-total"><span>${L("Total to pay")}</span><b>${money(withVat(sub))}</b></div>
        <div class="seg pay-method" role="group" aria-label="Payment">${METHODS.map(x => `<button type="button" data-m="${x}" class="${x === m ? "active" : ""}">${L(x)}</button>`).join("")}</div>
        <div class="kact"><button type="button" class="btn" data-pay>${L("Paid")}</button><button type="button" class="link" data-print>${L("Print bill")}</button>
          <button type="button" class="link" data-split-on>✂ ${L("Split the bill")}</button>${joinButtons(tb)}</div>
      </article>`;
  }
  // redraw one bill (in the list or in the window) after a change
  function redrawBill(card, tb, list) {
    const html = billHtml(tb, list), box = document.createElement("div");
    box.innerHTML = html;
    const fresh = box.firstElementChild;
    card.replaceWith(fresh);
    wireBill(fresh, list);
  }
  function wireBill(card, list) {
    const tb = card.dataset.table;
    wireJoin(card);
    const groups = leftGroups(list, inMine);
    card.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => {
      methodOf[tb] = b.dataset.m;
      card.querySelectorAll("[data-m]").forEach(x => x.classList.toggle("active", x === b));
    }));
    const on = card.querySelector("[data-split-on]"), off = card.querySelector("[data-split-off]");
    if (on) on.addEventListener("click", () => { splitOn[tb] = true; splitSel[tb] = {}; redrawBill(card, tb, list); });
    if (off) off.addEventListener("click", () => { delete splitOn[tb]; delete splitSel[tb]; redrawBill(card, tb, list); });
    if (splitOn[tb]) wireSplitRows(card, splitSel[tb], groups, () => redrawBill(card, tb, list));
    const chosen = () => (splitOn[tb] ? picksOf(splitSel[tb] || {}, groups) : null);
    card.querySelector("[data-print]").addEventListener("click", () => {
      if (splitOn[tb]) {
        const sel = splitSel[tb] || {};
        printBill(tb, groups.filter(g => +sel[g.key] > 0).map(g => Object.assign({}, g.l, { qty: Math.min(+sel[g.key], g.left), sum: g.l.free ? 0 : round(Math.min(+sel[g.key], g.left) * g.l.price) })), selSub(sel, groups));
      } else printBill(tb, groups.map(g => Object.assign({}, g.l, { qty: g.left, sum: g.l.free ? 0 : round(g.left * g.l.price) })), sum(list, t => leftOf(t, P())));
    });
    card.querySelector("[data-pay]").addEventListener("click", async e => {
      const picks = chosen();
      if (picks && !picks.length) { A().toast(L("Choose what this guest pays."), true); return; }
      const total = withVat(picks ? selSub(splitSel[tb], groups) : sum(list, t => leftOf(t, P()))), method = methodOf[tb] || "Cash";
      if (!confirm(`${tableName(tb)}${picks ? ` (${L("part of the bill")})` : ""}: ${money(total)} (${L("VAT included")}), ${L(method)}. ${L("Has the money been received?")}`)) return;
      e.target.disabled = true;
      try {
        const d = await A().api("payTable", picks ? { codes: list.map(t => t.Code), picks, method, part: myPart() } : { codes: list.map(t => t.Code), method, part: myPart() });
        d.tickets.forEach(replace);
        delete methodOf[tb]; delete splitSel[tb]; delete splitOn[tb];
        if ($("#billModal").open) $("#billModal").close();
        const left = sum(tickets.filter(t => t.Table === tb && unpaid(t)), t => leftOf(t, P()));
        A().toast(`${L("Paid")}: ${tableName(tb)}, ${money(total)}${left > 0 ? ` · ${L("still to pay")}: ${money(withVat(left))}` : ""}`);
        badges();
        renderBills();
      } catch (err) { A().toast(err.message, true); e.target.disabled = false; }
    });
  }

  /* ---- The waiter splits the bill at the table: who pays what (telebirr for the chosen items, or the cashier) ---- */
  let splitTable = "", waiterSel = {};
  function openSplit(tb) { splitTable = tb; waiterSel = {}; renderSplit(); $("#splitModal").showModal(); }
  function renderSplit() {
    const tb = splitTable, list = tickets.filter(t => t.Status === "Open" && t.Table === tb), groups = leftGroups(list, () => true);
    const now = selSub(waiterSel, groups), all = sum(list, t => leftOf(t, "Main") + leftOf(t, "Butcher"));
    $("#splitTitle").textContent = `✂ ${L("Split the bill")} · ${tableName(tb)}`;
    $("#splitBody").innerHTML = !groups.length ? `<p class="none">${L("Nothing left to pay.")}</p>` : `<p class="sub">${L("Choose what this guest pays. The rest stays on the table for the others.")}</p>
      <table class="bill-lines split-lines">${splitRows(waiterSel, groups)}</table>
      <div class="bill-total"><span>${L("This guest pays")}</span><b>${money(withVat(now))}</b></div>
      <p class="sub small">${L("VAT included")} · ${L("Left on the table after this")}: ${money(withVat(round(all - now)))}</p>
      <div class="kact">${telebirrOn ? `<button type="button" class="btn" data-split-tpay${now > 0 ? "" : " disabled"}>${L("Pay with telebirr")}</button>` : ""}
        <button type="button" class="link" data-split-print${now > 0 ? "" : " disabled"}>${L("Print this part")}</button></div>
      ${telebirrOn ? "" : `<p class="sub small">${L("Cash or card: the cashier takes this part (Split the bill on their screen).")}</p>`}`;
    wireSplitRows($("#splitBody"), waiterSel, groups, renderSplit);
    const tp = $("#splitBody [data-split-tpay]");
    if (tp) tp.addEventListener("click", () => { const picks = picksOf(waiterSel, groups); $("#splitModal").close(); openTpay(tb, picks); });
    const pr = $("#splitBody [data-split-print]");
    if (pr) pr.addEventListener("click", () => printBill(tb, groups.filter(g => +waiterSel[g.key] > 0).map(g => Object.assign({}, g.l, { qty: Math.min(+waiterSel[g.key], g.left), sum: g.l.free ? 0 : round(Math.min(+waiterSel[g.key], g.left) * g.l.price) })), now));
  }

  /* ================= Joining tables (waiter, cashier, admin) ================= */
  const canJoin = () => ["waiter", "cashier", "meatcashier", "admin"].includes(role());
  const joinButtons = tb => !canJoin() ? "" : `<span class="join-btns"><button type="button" class="link small" data-join="${esc(tb)}">⇄ ${L("Join a table")}</button>${
    guestsOf(tb).length ? `<button type="button" class="link small" data-split="${esc(tb)}">${L("Separate the tables")}</button>` : ""}</span>`;
  function wireJoin(el) {
    el.querySelectorAll("[data-join]").forEach(b => b.addEventListener("click", () => joinFlow(b.dataset.join)));
    el.querySelectorAll("[data-split]").forEach(b => b.addEventListener("click", async () => {
      const tb = b.dataset.split;
      if (!confirm(`${tableName(tb)}: ${L("separate the tables? What was ordered stays on this bill.")}`)) return;
      b.disabled = true;
      try { await A().api("splitTable", { table: tb }); if ($("#billModal").open) $("#billModal").close(); await load(); A().toast(L("The tables are separate again.")); }
      catch (err) { A().toast(err.message, true); b.disabled = false; }
    }));
  }
  function joinMode(on, text) {
    $("#tableModalTitle").textContent = L(on ? "Join two tables" : "Choose table");
    $("#joinStep").hidden = !on; if (on) $("#joinStep").textContent = text;
    $(".join-start").hidden = on || !canJoin();
  }
  // into given: choose the table to join to it; otherwise first the main table, then the one to join
  function joinFlow(into) {
    if ($("#billModal").open) $("#billModal").close();
    const tile = label => {
      const open = tickets.filter(t => t.Status === "Open" && t.Table === label);
      return label === into ? { cls: "t-mine", html: `<small>${L("main")}</small>` } : open.length ? { cls: "t-owes", html: `<small>${esc(open[0].Waiter)}</small>` } : null;
    };
    const step = () => {
      joinMode(true, into ? `${L("Main table")}: ${tableName(into)}. ${L("Now tap the table to join to it.")}` : L("Tap the main table: its number is kept."));
      floorMap($("#tableMap"), layout && layout.rooms, tile, pick);
    };
    const pick = async label => {
      if (!into) { into = label; step(); return; }
      if (label === into) { A().toast(L("These tables are already one table."), true); return; }
      if (!confirm(`${tableName(label)} → ${tableName(into)}. ${L("One table, one number, one bill: everything ordered on")} ${tableName(label)} ${L("goes on this bill.")}`)) return;
      try {
        await A().api("joinTables", { from: label, into });
        $("#tableModal").close();
        await load();
        A().toast(`${L("Joined")}: ${tableName(into)}`);
      } catch (err) { A().toast(err.message, true); }
    };
    step();
    if (!$("#tableModal").open) $("#tableModal").showModal();
  }
  $("#joinStart").addEventListener("click", () => joinFlow(null));
  $("#cashJoin").addEventListener("click", () => joinFlow(null));

  let paidToday = [];
  $("#paidPrint").addEventListener("click", () => {
    const per = {};
    paidToday.forEach(x => { per[x.m] = round((per[x.m] || 0) + x.amt); });
    window.SelamReceipt.print(company, { doc: L("Payments today") + (P() === "Butcher" ? " · " + L("Butcher counter") : ""),
      meta: [[L("Date"), new Date().toLocaleString("en-GB")], [L("Cashier"), isAdmin() || role() === "owner" ? L("All cashiers") : me()]],
      body: `<table>${paidToday.map(x => `<tr><td>${esc(x.time)}</td><td>${esc(tableName(x.table))} · ${esc(L(x.m))}</td><td>${fmt(x.amt)}</td></tr>`).join("")}
        ${Object.keys(per).map((m, i) => `<tr${i ? "" : ' class="s"'}><td></td><td>${esc(L(m))}</td><td>${fmt(per[m])} ETB</td></tr>`).join("")}
        <tr class="t"><td></td><td>${esc(L("Total"))} (${esc(L("VAT included"))})</td><td>${fmt(sum(paidToday, x => x.amt))} ETB</td></tr></table>
        <p style="text-align:left;margin-top:22px">${esc(L("Cashier signature"))}: ____________________</p>` });
  });
  function renderPaid() {
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const all = isAdmin() || role() === "owner";
    // one row per payment: a split bill paid by three guests gives three rows
    const paid = [];
    tickets.filter(t => +t[P() + " paid"] > 0 && String(t.Received).slice(0, 10) === today).forEach(t => {
      if (t.payLog && t.payLog.length) t.payLog.filter(x => x.p === P() && (all || x.by === me())).forEach(x =>
        paid.push({ time: String(x.at).slice(11), table: t.Table, amt: round((+x.amt || 0) + (+x.vat || 0)), m: x.m, by: x.by }));
      else if (all || t[P() + " cashier"] === me()) paid.push({ time: String(t.Received).slice(11), table: t.Table, m: t[P() + " payment"], by: t[P() + " cashier"],
        amt: round((+t[P() + " paid"] || 0) + (t[P() + " VAT"] !== undefined && t[P() + " VAT"] !== "" ? +t[P() + " VAT"] : vatOf(+t[P() + " paid"] || 0))) });
    });
    const per = {};
    paidToday = paid; $("#paidPrint").hidden = !paid.length;
    paid.forEach(x => { per[x.m] = round((per[x.m] || 0) + x.amt); });
    $("#paidSum").textContent = paid.length ? `· ${money(sum(paid, x => x.amt))} (${Object.keys(per).map(m => `${L(m)} ${fmt(per[m])}`).join(", ")})` : "";
    $("#paidList").innerHTML = paid.length ? `<div class="table-wrap"><table><thead><tr><th>${L("Time")}</th><th>${L("Table")}</th><th>ETB</th><th>${L("Payment")}</th><th>${L("Cashier")}</th></tr></thead><tbody>` +
      paid.map(x => `<tr><td>${esc(x.time)}</td><td translate="no">${esc(tableName(x.table))}</td><td>${fmt(x.amt)}</td><td>${esc(L(x.m))}</td><td translate="no">${esc(x.by)}</td></tr>`).join("") +
      `</tbody></table></div>` : `<p class="none">${L("Nothing yet today.")}</p>`;
  }

  // The bill: the company's logo, name, address, TIN and VAT number at the top (admin-receipt.js)
  function printBill(tb, lines, total) {
    const codes = [...new Set(tickets.filter(t => t.Status === "Open" && hostOf(t.Table) === hostOf(tb)).map(t => short(t.Code)))].join(", ");
    const waiter = [...new Set(tickets.filter(t => t.Status === "Open" && hostOf(t.Table) === hostOf(tb)).map(t => t.Waiter))].join(", ");
    window.SelamReceipt.print(company, { doc: L("Bill"), meta: [[L("Table"), tableName(tb)], [L("Bill no."), codes], [L("Date"), new Date().toLocaleString("en-GB")],
      [L("Waiter"), waiter], [L(role() === "waiter" ? "Printed by" : "Cashier"), me()]],
      body: `<table>${lines.map(l => `<tr><td>${esc(qtyText(l))}</td><td>${esc(dish(l))}${l.free ? ` (${esc(L("offered by"))} ${esc(l.free.by)})` : ""}</td><td>${l.free ? "0" : fmt(l.sum)}</td></tr>`).join("")}
      <tr class="s"><td></td><td>${esc(L("Subtotal"))}</td><td>${fmt(total)} ETB</td></tr>
      <tr><td></td><td>${esc(L("VAT"))} ${vatPct()}%</td><td>${fmt(vatOf(total))} ETB</td></tr>
      <tr class="t"><td></td><td>${esc(L("Total to pay"))}</td><td>${fmt(withVat(total))} ETB</td></tr></table>` });
  }

  /* ================= Staff KPIs (owner, general manager) ================= */
  let kpi = null, kpiDays = 7;
  $$("#kpiRange button").forEach(b => b.addEventListener("click", () => {
    kpiDays = +b.dataset.days;
    $$("#kpiRange button").forEach(x => x.classList.toggle("active", x === b));
    loadKpis();
  }));
  async function loadKpis() {
    $("#kpiTiles").innerHTML = `<div class="tile loading">${L("Loading…")}</div>`;
    try { kpi = (await A().api("kpis", { days: kpiDays })).kpis; renderKpis(); }
    catch (err) { $("#kpiTiles").innerHTML = `<div class="tile error">${esc(err.message)}</div>`; }
  }
  const mins = v => (v == null ? "–" : `${v} ${L("min")}`);
  const pct = v => (v == null ? "–" : `${v}%`);
  function table(el, heads, rows, empty) {
    el.innerHTML = rows.length ? `<table><thead><tr>${heads.map(([h, num]) => `<th${num ? ' class="num"' : ""}>${L(h)}</th>`).join("")}</tr></thead><tbody>` +
      rows.map(r => `<tr>${r.map((c, i) => `<td${heads[i][1] ? ' class="num"' : ""}${i === 0 ? ' translate="no"' : ""}>${c}</td>`).join("")}</tr>`).join("") + `</tbody></table>`
      : `<p class="none">${L(empty || "Nothing in this period.")}</p>`;
  }
  function renderKpis() {
    const k = kpi, t = k.tiles;
    const tile = (label, value, note, cls) => `<div class="tile ${cls || ""}"><span>${L(label)}</span><b>${value}</b><small>${L(note)}</small></div>`;
    $("#kpiTiles").innerHTML =
      tile("Rounds at the tables", fmt(t.rounds), "orders sent by waiters") +
      tile("Order to served", mins(t.avgServe), "average, all stations") +
      tile("Cancelled rounds", fmt(t.cancelled), "by waiters or the owner", t.cancelled ? "alert" : "") +
      tile("Online orders", fmt(t.onlineOrders), t.onlineReady == null ? "from the website" : `${L("ready in")} ${mins(t.onlineReady)}`) +
      tile("Guests checked in", fmt(t.checkins), t.occupancy == null ? "" : `${L("occupancy")} ${t.occupancy}%`);
    table($("#kpiWaiters"), [["Waiter"], ["Rounds", 1], ["Tables", 1], ["Dishes", 1], ["Order to served", 1], ["Cancelled", 1]],
      k.waiters.map(w => [esc(w.name), fmt(w.rounds), fmt(w.tables), fmt(w.dishes), mins(w.avgServe), w.cancelled ? `<span class="bad">${w.cancelled}</span>` : "0"]));
    $("#kpiTargets").textContent = `${L("On time = ready within")} ${k.targets.kitchen} ${L("min (kitchen)")}, ${k.targets.bar} ${L("min (bar)")}, ${k.targets.butcher} ${L("min (butcher)")}.`;
    table($("#kpiStations"), [["Station"], ["Rounds", 1], ["Marked ready", 1], ["Order to ready", 1], ["On time", 1], ["Slowest", 1]],
      k.stations.map(s => [L(STATION_NAMES[s.station]), fmt(s.tickets), fmt(s.ready), mins(s.avgReady), s.onTime != null && s.onTime < 80 ? `<span class="bad">${pct(s.onTime)}</span>` : pct(s.onTime), mins(s.slowest)]));
    table($("#kpiPeople"), [["Name"], ["Station"], ["Rounds ready", 1], ["Order to ready", 1]],
      k.stationPeople.map(p => [esc(p.name), L(STATION_NAMES[p.station]), fmt(p.n), mins(p.avgReady)]));
    table($("#kpiCashiers"), [["Cashier"], ["Kitchen & bar", 1], ["Butcher", 1]], k.cashiers.map(c => [esc(c.name), fmt(c.main), fmt(c.butcher)]));
    $("#kpiOnline").innerHTML = `<ul class="plain"><li>${L("Orders")}: <b>${fmt(k.online.orders)}</b></li><li>${L("Rejected or cancelled")}: <b>${fmt(k.online.rejected)}</b></li><li>${L("Time to ready")}: <b>${mins(k.online.avgReady)}</b></li></ul>`;
    table($("#kpiRooms"), [["Name"], ["Confirmed", 1], ["Check in", 1], ["Check out", 1]], k.rooms.map(r => [esc(r.name), fmt(r.confirmed), fmt(r.checkins), fmt(r.checkouts)]));
    table($("#kpiStock"), [["Counted by"], ["Counts", 1], ["Missing", 1], ["Extra", 1]],
      k.stock.map(c => [esc(c.name), fmt(c.counts), c.missing ? `<span class="bad">${fmt(c.missing)}</span>` : "0", fmt(c.extra)]));
  }

  /* ================= Departments: KPIs and what to improve ================= */
  const DEPT_NAMES = { waiters: "Waiters", kitchen: "Kitchen", bar: "Bar", butcher: "Butcher counter", cashiers: "Cashiers", stock: "Stock",
    rooms: "Rooms", sales: "Sales", team: "Team & holidays" };
  let depts = null, deptDays = 7;
  $$("#deptRange button").forEach(b => b.addEventListener("click", () => {
    deptDays = +b.dataset.days;
    $$("#deptRange button").forEach(x => x.classList.toggle("active", x === b));
    loadDepts();
  }));
  async function loadDepts() {
    $("#depts").innerHTML = `<p class="none">${L("Loading…")}</p>`;
    try { depts = (await A().api("insights", { days: deptDays })).insights; renderDepts(); }
    catch (err) { $("#depts").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }
  // "{name} takes {m} min…": the sentence in the chosen language, with the values filled in
  const fill = (t, v) => esc(L(t)).replace(/\{(\w+)\}/g, (m, k) => (k === "role" ? esc(L(A().roleName(v[k]))) : k === "a" ? fmt(v[k]) : esc(v[k] == null ? "" : v[k])));
  function renderDepts() {
    $("#depts").innerHTML = depts.depts.map(d => {
      const warn = d.todo.filter(x => x.level === "warn").length;
      return `<article class="card dept${warn ? " has-warn" : ""}">
        <header><h3>${L(DEPT_NAMES[d.key] || d.key)}</h3>${warn ? `<span class="badge">${warn}</span>` : ""}</header>
        <div class="dept-kpis">${d.kpis.map(([k, v]) => `<div><span>${esc(L(k))}</span><b>${esc(typeof v === "number" ? fmt(v) : L(String(v)))}</b></div>`).join("") || `<p class="none">${L("No numbers yet.")}</p>`}</div>
        <ul class="todo">${d.todo.map(x => `<li class="lv-${x.level}">${fill(x.t, x.v)}</li>`).join("") || `<li class="lv-good">${L("Nothing to improve here right now.")}</li>`}</ul>
      </article>`;
    }).join("");
  }

  /* ================= Holidays ================= */
  let leave = null, leaveFrom = 0;
  const canPlan = () => isAdmin() || isManager();
  const isoDay = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const TEAM = ["reception", "rooms", "kitchen", "butcher", "waiter", "barista", "cashier", "meatcashier", "inventory"];
  async function loadLeave() {
    try { leave = await A().api("listLeave"); renderLeave(); }
    catch (err) { $("#leaveGrid").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }
  $("#leavePrev").addEventListener("click", () => { leaveFrom -= 14; renderLeave(); });
  $("#leaveNext").addEventListener("click", () => { leaveFrom += 14; renderLeave(); });
  $("#leaveToday").addEventListener("click", () => { leaveFrom = 0; renderLeave(); });
  function renderLeave() {
    if (!leave) return;
    $("#leaveAddBtn").hidden = !canPlan();
    const days = Array.from({ length: 28 }, (_, i) => isoDay(leaveFrom + i));
    const staff = leave.staff.slice().sort((a, b) => (TEAM.indexOf(a.role) - TEAM.indexOf(b.role)) || a.name.localeCompare(b.name));
    const away = (u, d) => leave.leave.find(l => l.user === u && l.from <= d && l.to >= d);
    const byRole = group(staff.filter(s => TEAM.includes(s.role)), s => s.role);
    const gaps = d => Object.keys(byRole).filter(r => byRole[r].every(s => away(s.user, d)));
    const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    $("#leaveGrid").innerHTML = staff.length ? `<table><thead><tr><th class="who-col">${L("Staff")}</th>${days.map(d => {
      const dt = new Date(d + "T12:00:00"), g = gaps(d), we = dt.getDay() === 0 || dt.getDay() === 6;
      return `<th class="${g.length ? "gap" : ""}${we ? " we" : ""}${d === isoDay(0) ? " today" : ""}" title="${esc(g.length ? `${L("Nobody available:")} ${g.map(r => L(A().roleName(r))).join(", ")}` : "")}">
        <span>${L(WD[dt.getDay()])}</span><b>${dt.getDate()}</b></th>`;
    }).join("")}</tr></thead><tbody>` + staff.map(s => `<tr><th class="who-col"><span translate="no">${esc(s.name)}</span><small>${esc(L(A().roleName(s.role)))}</small></th>${days.map(d => {
      const l = away(s.user, d);
      return l ? `<td class="lv lv-${esc(l.type.toLowerCase().replace(/ /g, "-"))}" title="${esc(L(l.type) + (l.note ? ": " + l.note : ""))}">${esc(L(l.type).slice(0, 1))}</td>` : `<td></td>`;
    }).join("")}</tr>`).join("") + `</tbody></table>` : `<p class="none">${L("No staff accounts yet.")}</p>`;
    const coming = leave.leave.filter(l => l.to >= isoDay(0));
    $("#leaveList").innerHTML = coming.length ? `<table><thead><tr><th>${L("Name")}</th><th>${L("Role")}</th><th>${L("From")}</th><th>${L("Until (included)")}</th><th>${L("Type")}</th><th>${L("Note (optional)")}</th><th></th></tr></thead><tbody>` +
      coming.map(l => `<tr><td translate="no">${esc(l.name)}</td><td>${esc(L(A().roleName(l.role)))}</td><td>${esc(l.from)}</td><td>${esc(l.to)}</td><td>${esc(L(l.type))}</td><td translate="no">${esc(l.note)}</td>
        <td>${canPlan() && (isAdmin() || TEAM.includes(l.role)) ? `<button type="button" class="link danger small" data-del="${esc(l.id)}">${L("Delete")}</button>` : ""}</td></tr>`).join("") + `</tbody></table>`
      : `<p class="none">${L("No holidays planned.")}</p>`;
    $$("#leaveList [data-del]").forEach(b => b.addEventListener("click", async () => {
      if (!confirm(L("Delete this holiday?"))) return;
      try { leave = await A().api("deleteLeave", { id: b.dataset.del }); renderLeave(); } catch (err) { A().toast(err.message, true); }
    }));
  }
  const leaveForm = $("#leaveForm");
  $("#leaveAddBtn").addEventListener("click", async () => {
    if (!leave) await loadLeave();
    if (!leave) return;
    leaveForm.elements.user.innerHTML = `<option value="">${L("Choose…")}</option>` + leave.staff.filter(s => isAdmin() || TEAM.includes(s.role))
      .sort((a, b) => a.name.localeCompare(b.name)).map(s => `<option value="${esc(s.user)}">${esc(s.name)} · ${esc(L(A().roleName(s.role)))}</option>`).join("");
    leaveForm.reset();
    leaveForm.elements.from.value = isoDay(0);
    leaveForm.elements.to.value = isoDay(0);
    $("#leaveMsg").textContent = "";
    $("#leaveModal").showModal();
  });
  leaveForm.elements.from.addEventListener("change", () => { if (leaveForm.elements.to.value < leaveForm.elements.from.value) leaveForm.elements.to.value = leaveForm.elements.from.value; });
  leaveForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = leaveForm.elements;
    try {
      leave = await A().api("saveLeave", { user: f.user.value, type: f.type.value, from: f.from.value, to: f.to.value, note: f.note.value });
      $("#leaveModal").close();
      A().toast(L("Saved."));
      renderLeave();
    } catch (err) { $("#leaveMsg").textContent = err.message; }
  });

  /* ================= Tables: rooms and how many tables (manager, admin) ================= */
  let rooms = null, roomsDefault = true, waiterNames = [], roomsSaved = "";
  const keepRooms = d => { rooms = d.rooms.map(x => Object.assign({}, x)); roomsDefault = d.isDefault; roomsSaved = JSON.stringify(rooms); };
  async function loadLayout() {
    try {
      const r = await A().api("getLayout"), d = r.layout;
      keepRooms(d);
      waiterNames = r.waiters || [];
      if (layout) layout.assign = d.assign || {};
      renderLayout();
    } catch (err) { $("#layoutRows").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }
  /* ================= Team plan: which waiter serves which tables (manager, admin) ================= */
  // plan = every table with its waiters. Saved compactly: a whole room when all its tables have the same waiters.
  let plan = null, planSaved = "", planRooms = [], planWaiters = [], planPick = "";
  const PLAN_COLORS = ["#3b7dd8", "#2e7d5b", "#b35c00", "#8e44ad", "#c0392b", "#16808a", "#6d5a00", "#4d5bd1"];
  const colorOf = n => PLAN_COLORS[planWaiters.indexOf(n) % PLAN_COLORS.length] || "#777";
  async function loadPlan() {
    try {
      const r = await A().api("getLayout"), d = r.layout;
      planRooms = d.rooms.filter(x => x.tables > 0);
      planWaiters = r.waiters || [];
      if (layout) layout.assign = d.assign || {};
      plan = {};
      planRooms.forEach(rm => roomTables(rm).forEach(t => { plan[t] = servedBy(d.assign || {}, rm, t).filter(n => planWaiters.includes(n)); }));
      planSaved = JSON.stringify(plan);
      if (!planWaiters.includes(planPick)) planPick = planWaiters[0] || "";
      renderPlan();
    } catch (err) { $("#planMap").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }
  function compactPlan() {
    const out = {};
    planRooms.forEach(rm => {
      const ts = roomTables(rm), keys = ts.map(t => (plan[t] || []).slice().sort().join("|"));
      if (keys.every(k => k === keys[0])) { if (keys[0]) out[rm.code] = plan[ts[0]].slice(); }
      else ts.forEach(t => { if ((plan[t] || []).length) out[t] = plan[t].slice(); });
    });
    return out;
  }
  // "1–3, 5" for a list of table numbers
  const ranges = nums => nums.reduce((a, n) => { const l = a[a.length - 1]; if (l && n === l[1] + 1) l[1] = n; else a.push([n, n]); return a; }, [])
    .map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
  function renderPlan() {
    if (!plan) return;
    if (!planWaiters.length) {
      $("#planWho").innerHTML = `<p class="none">${L("No waiter accounts yet. Add them under Staff.")}</p>`;
      $("#planMap").innerHTML = ""; $("#planSummary").hidden = true; $("#planBar").hidden = true; return;
    }
    const count = n => Object.values(plan).filter(l => l.includes(n)).length;
    $("#planWho").innerHTML = planWaiters.map(n => `<button type="button" class="plan-chip${n === planPick ? " on" : ""}" data-n="${esc(n)}" aria-pressed="${n === planPick}" style="--c:${colorOf(n)}">
      <i aria-hidden="true"></i><span translate="no">${esc(n)}</span> <small>${count(n)} ${L(count(n) === 1 ? "table" : "tables")}</small></button>`).join("");
    $$("#planWho [data-n]").forEach(b => b.addEventListener("click", () => { planPick = b.dataset.n; renderPlan(); }));
    $("#planMap").innerHTML = planRooms.map(rm => {
      const ts = roomTables(rm), all = ts.every(t => plan[t].includes(planPick));
      return `<section class="room plan-room" data-room="${esc(rm.code)}"><h3><span translate="no">${esc(roomLabel(rm))}</span>
        <button type="button" class="btn btn-ghost btn-small whole-btn${all ? " is-on" : ""}" data-whole>${all ? `✕ ${L("Take the room back")}` : `＋ ${L("Whole room")}`}</button></h3>
        <div class="room-tables">${ts.map((t, i) => {
          const who = plan[t], on = who.includes(planPick);
          return `<button type="button" class="tbl plan-t${on ? " on" : ""}${who.length ? "" : " nobody"}" data-t="${esc(t)}" aria-pressed="${on}" title="${esc(who.join(", ") || L("Nobody yet"))}"
            style="--c:${who.length ? colorOf(who[0]) : "transparent"}"><b>${i + 1}</b><small translate="no">${esc(who.map(n => n.split(" ")[0]).join(", "))}</small></button>`;
        }).join("")}</div></section>`;
    }).join("");
    const toggle = (t, give) => { const l = plan[t], i = l.indexOf(planPick); if (give && i < 0) l.push(planPick); if (!give && i >= 0) l.splice(i, 1); };
    $$("#planMap [data-t]").forEach(b => b.addEventListener("click", () => { toggle(b.dataset.t, !plan[b.dataset.t].includes(planPick)); renderPlan(); }));
    $$("#planMap [data-whole]").forEach(b => b.addEventListener("click", () => {
      const rm = planRooms.find(x => x.code === b.closest("[data-room]").dataset.room), ts = roomTables(rm);
      const give = !ts.every(t => plan[t].includes(planPick));
      ts.forEach(t => toggle(t, give));
      renderPlan();
    }));
    // Summary: each waiter's tables, and the tables nobody serves
    const line = n => planRooms.map(rm => {
      const nums = roomTables(rm).map((t, i) => (plan[t].includes(n) ? i + 1 : 0)).filter(Boolean);
      return !nums.length ? "" : `<span translate="no">${esc(roomLabel(rm))}</span> ${nums.length === rm.tables ? `<span class="sub">(${L("all")})</span>` : esc(ranges(nums))}`;
    }).filter(Boolean).join(" · ");
    const free = Object.keys(plan).filter(t => !plan[t].length).length;
    $("#planSummary").hidden = false;
    $("#planSummary").innerHTML = `<h3>${L("Who serves where")}</h3><ul class="plan-sum">` + planWaiters.map(n => `<li><i style="background:${colorOf(n)}" aria-hidden="true"></i><b translate="no">${esc(n)}</b>
      <span>${line(n) || `<span class="sub">${L("No tables yet")}</span>`}</span></li>`).join("") + `</ul>` +
      (free ? `<p class="warn-text small">⚠ ${free} ${L(free === 1 ? "table has no waiter" : "tables have no waiter")}</p>` : `<p class="ok small">✓ ${L("Every table has a waiter")}</p>`);
    const dirty = JSON.stringify(plan) !== planSaved;
    $("#planBar").hidden = !dirty;
    $("#planState").textContent = L("Not saved yet");
  }
  $("#planUndo").addEventListener("click", () => { plan = JSON.parse(planSaved); renderPlan(); });
  $("#planSave").addEventListener("click", async () => {
    const btn = $("#planSave");
    btn.disabled = true;
    try {
      const d = (await A().api("saveAssign", { assign: compactPlan() })).layout;
      if (layout) layout.assign = d.assign || {};
      planSaved = JSON.stringify(plan);
      renderPlan();
      A().toast(L("Saved. Each waiter sees their tables first."));
    } catch (err) { A().toast(err.message, true); }
    btn.disabled = false;
  });
  addEventListener("admin:view", e => { if (e.detail === "team" && ["manager", "admin"].includes(role())) loadPlan(); });
  function renderLayout() {
    $("#layoutNote").textContent = L(roomsDefault ? "This is the default layout. Change the rooms or the number of tables, then press Save."
      : "Your own layout. “Back to the default” brings back the standard rooms.");
    $("#layoutRows").innerHTML = `<table class="layout-table"><thead><tr><th>${L("Room")}</th><th>${L("Name in Amharic")}</th><th>${L("Code")}</th><th class="num">${L("Tables")}</th><th></th></tr></thead><tbody>` +
      rooms.map((r, i) => `<tr data-i="${i}"><td><input data-k="name" value="${esc(r.name)}" maxlength="40"></td><td><input data-k="am" value="${esc(r.am || "")}" maxlength="40" class="am"></td>
        <td><input data-k="code" value="${esc(r.code)}" maxlength="4" class="code-in"></td><td class="num"><input data-k="tables" type="number" min="0" max="60" value="${esc(r.tables)}" class="qty-in"></td>
        <td><button type="button" class="icon" data-rm aria-label="${esc(L("Remove"))}">✕</button></td></tr>`).join("") + `</tbody></table>`;
    $$("#layoutRows [data-k]").forEach(inp => inp.addEventListener("input", () => {
      const r = rooms[+inp.closest("tr").dataset.i];
      r[inp.dataset.k] = inp.dataset.k === "tables" ? Math.max(0, Math.min(60, +inp.value || 0)) : inp.dataset.k === "code" ? inp.value.toUpperCase().replace(/[^A-Z0-9]/g, "") : inp.value;
      previewLayout();
    }));
    $$("#layoutRows [data-rm]").forEach(b => b.addEventListener("click", () => { rooms.splice(+b.closest("tr").dataset.i, 1); renderLayout(); }));
    previewLayout();
  }
  // The map is the editor: ＋ adds a table at the end of a room, ✕ takes the last one away
  function previewLayout() {
    const who = assignNow(), el = $("#layoutPreview");
    el.innerHTML = rooms.map((r, i) => {
      const names = r.code ? roomWaiters(who, r) : [], n = r.tables;
      return `<section class="room" data-i="${i}"><h3><span translate="no">${esc(roomLabel(r) || r.name || L("New room"))}</span> <small class="sub">${n} ${L(n === 1 ? "table" : "tables")}</small>${
        names.length ? ` <small class="room-waiters">👤 ${esc(names.join(", "))}</small>` : ""}</h3><div class="room-tables">` +
        Array.from({ length: n }, (_, k) => `<div class="tbl t-free" data-t="${esc(r.code + "-" + (k + 1))}"><b>${k + 1}</b>${k === n - 1
          ? `<button type="button" class="tbl-x" data-rm-t aria-label="${esc(L("Remove table") + " " + n)}" title="${esc(L("Remove table") + " " + n)}">✕</button>` : ""}</div>`).join("") +
        (n < 60 ? `<button type="button" class="tbl tbl-add" data-add-t aria-label="${esc(L("Add a table"))}" title="${esc(L("Add a table"))}">＋</button>` : "") + `</div></section>`;
    }).join("") + (rooms.length < 20 ? `<button type="button" class="room room-add" data-add-room>＋ ${L("Add a room")}</button>` : "");
    const at = b => rooms[+b.closest("[data-i]").dataset.i];
    el.querySelectorAll("[data-add-t]").forEach(b => b.addEventListener("click", () => { at(b).tables++; renderLayout(); }));
    el.querySelectorAll("[data-rm-t]").forEach(b => b.addEventListener("click", () => {
      const r = at(b), label = `${r.code}-${r.tables}`;
      if (tickets.some(t => t.Status === "Open" && t.Table === label)) { A().toast(`${tableName(label)}: ${L("this table still has an open bill. Close it first.")}`, true); return; }
      r.tables--; renderLayout();
    }));
    const addRoom = el.querySelector("[data-add-room]");
    if (addRoom) addRoom.addEventListener("click", () => $("#layoutAdd").click());
    $("#layoutBar").hidden = JSON.stringify(rooms) === roomsSaved;
  }
  $("#layoutAdd").addEventListener("click", () => {
    let n = rooms.length + 1;
    while (rooms.some(r => r.code === "R" + n)) n++;
    rooms.push({ code: "R" + n, name: "", am: "", tables: 4 });
    renderLayout();
    const first = $$("#layoutRows tr:last-child input")[0];
    first.scrollIntoView({ block: "center" }); first.focus();
  });
  $("#layoutUndo").addEventListener("click", () => { rooms = JSON.parse(roomsSaved); renderLayout(); });
  $("#layoutSave2").addEventListener("click", () => $("#layoutSave").click());
  $("#layoutSave").addEventListener("click", async () => {
    try {
      const d = (await A().api("saveLayout", { rooms })).layout;
      layout = d; keepRooms(d);
      renderLayout();
      A().toast(L("Saved. Waiters and cashiers see the new tables now."));
    } catch (err) { A().toast(err.message, true); }
  });
  $("#layoutReset").addEventListener("click", async () => {
    if (!confirm(L("Go back to the default rooms and tables?"))) return;
    try {
      const d = (await A().api("saveLayout", { reset: true })).layout;
      layout = d; keepRooms(d);
      renderLayout();
    } catch (err) { A().toast(err.message, true); }
  });

  /* ================= Events from admin.js ================= */
  addEventListener("admin:start", () => {
    joins = {}; $("#cashJoin").hidden = !canJoin();
    tickets = []; seen = null; fmenu = null; cart = []; view = ""; paySeen = null; layout = null; offerSt = {}; offerSeen = null;
    if (seesAll()) { posMine = false; $$("#posMine button").forEach(b => b.classList.toggle("active", b.dataset.mine === "0")); }
    clearInterval(timer);
    if (!usesFloor()) return;
    load();
    setupAlerts();
    // Floor staff: always up to date (and ringing). The owner: only while a floor tab is open.
    // Waiters every 10 seconds, even with the page in the background, so they hear when dishes are ready.
    const waiter = role() === "waiter";
    timer = setInterval(() => {
      if (document.hidden && !waiter) return;
      if (!seesAll() || FLOOR_VIEWS.includes(view)) load();
      if (view === "waiter" && !isManager() && !document.hidden) loadFloorMenu();
    }, waiter ? 10000 : 15000);
  });
  addEventListener("admin:view", e => {
    view = e.detail;
    if (FLOOR_VIEWS.includes(view)) { render(); if (seesAll()) load(); }
    if (view === "waiter" && !isManager()) loadFloorMenu();
    if (view === "kpi") loadKpis();
    if (view === "depts") loadDepts();
    if (view === "leave") loadLeave();
    if (view === "tables") loadLayout();
  });
  addEventListener("admin:stop", () => {
    clearInterval(timer);
    tickets = []; seen = null; fmenu = null; cart = []; view = "";
  });
  // Language switched: draw again, so dish names and messages follow
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => {
    if (!A() || !A().session()) return;
    render();
    if (view === "kpi" && kpi) renderKpis();
    if (view === "depts" && depts) renderDepts();
    if (view === "leave" && leave) renderLeave();
    if (view === "tables" && rooms) renderLayout();
  }, 0)));
  // keep "x min ago" fresh
  setInterval(() => { if (A() && A().session() && FLOOR_VIEWS.includes(view)) render(); }, 60000);
})();
