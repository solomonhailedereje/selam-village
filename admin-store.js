/* Admin page: stock.
   - Stock (bar, kitchen): what is on the shelf, what is missing, requests to the store and confirming what arrived.
   - Store (inventory): deliveries into the store, supplying the requests, counting the store, stock items, history.
   The owner and the general manager look at both (the manager without prices). Loaded before admin.js. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  // the role on screen: the admin looking at another role's screen sees exactly what that role sees
  const role = () => (A().asRole ? A().asRole() : (A().session() || {}).role);
  const viewing = () => !!(A().viewing && A().viewing());
  const MY_DEPT = { barista: "bar", kitchen: "kitchen" };
  const DEPTS = { bar: "Bar", kitchen: "Kitchen" };
  const REASONS = { Sale: "Sale", Delivery: "Delivery received", Count: "Count", Cancelled: "Cancelled", "To bar": "Sent to the bar",
    "To kitchen": "Sent to the kitchen", "From store": "Received from the store" };
  const STATUS = { Requested: "Waiting for the store", Supplied: "On the way: confirm what arrived", Received: "Received", Cancelled: "Cancelled" };
  const PLACES = { warehouse: "Store", bar: "Bar", kitchen: "Kitchen" };
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
  const round = n => Math.round(n * 100) / 100;
  const isAdmin = () => role() === "admin";
  const isStore = () => ["admin", "inventory"].includes(role());
  const seesMoney = () => ["admin", "owner"].includes(role());
  const myDept = () => MY_DEPT[role()] || "";
  let data = null, dept = "bar", view = "", timer = null, seen = null;
  const STORE_VIEWS = ["store", "storereq", "storelog"];

  const usesStock = () => ["admin", "manager", "inventory", "barista", "kitchen"].includes(role());
  async function load(quiet) {
    if (!usesStock()) return;
    try { data = await A().api("listStore"); } catch (err) {
      if (!quiet) ["#stockList", "#storeList"].forEach(id => { const el = $(id); if (el) el.innerHTML = `<p class="none error">${esc(err.message)}</p>`; });
      return;
    }
    notify();
    badges();
    if (view === "stock") renderStock();
    if (STORE_VIEWS.includes(view)) renderStore();
  }

  // Beep when something needs this person: a new request (store), items on the way (bar, kitchen)
  function notify() {
    const keys = [];
    data.requests.forEach(r => {
      if (role() === "inventory" && r.status === "Requested") keys.push(r.id + "R");
      if (myDept() && r.dept === myDept() && r.status === "Supplied") keys.push(r.id + "S");
      if (myDept() && r.dept === myDept() && r.status === "Cancelled") keys.push(r.id + "C");
    });
    if (seen) {
      const fresh = keys.filter(k => !seen.has(k));
      if (fresh.length) {
        const k = fresh[0], r = data.requests.find(x => x.id === k.slice(0, -1));
        A().beep();
        if (k.endsWith("R")) storeAlert(r);
        A().toast(k.endsWith("R") ? `${L("New request from:")} ${L(DEPTS[r.dept])}`
          : k.endsWith("S") ? L("The store sent your items. Confirm what arrived.") : L("A request was refused or cancelled."), k.endsWith("C"));
      }
    }
    seen = new Set([...(seen || []), ...keys]);
  }
  // The inventory person: vibration and, with the page in the background, a phone or computer notification
  let swReg = null;
  function storeAlert(r) {
    try { navigator.vibrate && navigator.vibrate([400, 200, 400]); } catch (_) {}
    document.title = `🔔 ${L("New request")} · ${baseTitle}`;
    if (!("Notification" in window) || Notification.permission !== "granted" || (!document.hidden && document.hasFocus())) return;
    const title = `📦 ${L("New request from:")} ${L(DEPTS[r.dept])}`;
    const opts = { body: r.lines.map(l => `${fmt(l.asked)}${l.unit ? " " + l.unit : ""} ${l.name}`).join("\n") + (r.note ? `\n${r.note}` : ""), tag: "selam-store", renotify: true, icon: "images/logo.png", vibrate: [400, 200, 400] };
    try { if (swReg) swReg.showNotification(title, opts); else new Notification(title, opts); } catch (_) {}
  }
  const baseTitle = document.title;
  addEventListener("focus", () => { document.title = baseTitle; });
  function setupStoreAlerts() {
    const btns = $$(".store-alerts");
    if (!btns.length) return;
    const btn = { set hidden(v) { btns.forEach(b => { b.hidden = v; }); }, set textContent(v) { btns.forEach(b => { b.textContent = v; }); }, set disabled(v) { btns.forEach(b => { b.disabled = v; }); },
      set onclick(f) { btns.forEach(b => { b.onclick = f; }); } };
    const ok = "Notification" in window, inv = role() === "inventory";
    const paint = () => {
      btn.hidden = !inv || !ok || Notification.permission === "granted";
      btn.textContent = L(ok && Notification.permission === "denied" ? "Alerts are blocked in the browser settings" : "🔔 Turn on alerts for new requests");
      btn.disabled = ok && Notification.permission === "denied";
    };
    if (inv && ok && "serviceWorker" in navigator) navigator.serviceWorker.register("admin-sw.js").then(x => { swReg = x; }).catch(() => {});
    paint();
    btn.onclick = async () => { try { await Notification.requestPermission(); } catch (_) {} paint(); if (Notification.permission === "granted") { A().toast(L("Alerts are on. Keep this page open (it can be in the background).")); A().beep(); } };
  }
  const lowShelf = s => s.active && s.lowAt !== "" && s.inStock <= s.lowAt;
  // How full: the bar's end is three times the warn level; the tick is the warn level. Red only together with the "low" word.
  const level = (have, warn) => {
    if (warn === "" || warn == null || !(+warn > 0)) return "";
    const top = Math.max(+warn * 3, have, 1), pct = Math.max(0, Math.min(100, (have / top) * 100));
    return `<span class="lvl${have <= +warn ? " is-low" : ""}" title="${esc(`${fmt(have)} · ${L("Warn at")} ${fmt(warn)}`)}" aria-hidden="true"><i style="width:${pct}%"></i><em style="left:${(+warn / top) * 100}%"></em></span>`;
  };
  const lowStore = s => s.active && s.storeLowAt !== "" && s.warehouse <= s.storeLowAt;
  function badges() {
    const show = (sel, n) => { const b = $(sel); if (b) { b.hidden = !n; b.textContent = n; } };
    const d = myDept();
    show("#lowBadge", data.stock.filter(s => (!d || s.store === d) && lowShelf(s)).length + data.requests.filter(r => (!d || r.dept === d) && r.status === "Supplied").length);
    show("#reqBadge", data.requests.filter(r => r.status === "Requested").length);
  }

  /* ---------- Stock: one department's shelf ---------- */
  $$("#stockDept button").forEach(b => b.addEventListener("click", () => {
    dept = b.dataset.dept;
    $$("#stockDept button").forEach(x => x.classList.toggle("active", x === b));
    renderStock();
  }));
  const unitOf = s => (s.unit ? ` <span class="sub" translate="no">${esc(s.unit)}</span>` : "");
  const canCountShelf = () => isAdmin() || !!myDept();
  const canRequest = () => isAdmin() || !!myDept();

  // the tab is "Inventory" for the bar and the kitchen (their own shelf), "Stock" for the others
  function stockTab() {
    const tab = $('.views [data-view="stock"]');
    if (tab && tab.firstChild && tab.firstChild.nodeType === 3) tab.firstChild.textContent = (myDept() ? L("Inventory") : L("Stock")) + " ";
  }
  function renderStock() {
    if (!data) return;
    const d = myDept() || dept;
    $("#stockDept").hidden = !!myDept();
    // the bar and the kitchen: "Inventory", their own shelf, and orders to the inventory person
    $("#stockTitle").textContent = myDept() ? `${L("Inventory")} · ${L(DEPTS[d])}` : L("Stock");
    $("#reqBtn").hidden = !canRequest();
    $("#reqBtn").textContent = myDept() ? `📦 ${L("Order from the inventory")}` : L("+ Request from the store");
    stockTab();
    const coming = myDept() ? data.requests.filter(r => r.dept === d && r.status === "Supplied") : [];
    $("#stockArrive").hidden = !coming.length;
    $("#stockArrive").innerHTML = coming.length ? `<p><b>📦 ${coming.length} ${L(coming.length === 1 ? "delivery is on the way" : "deliveries are on the way")}</b> · ${L("Count what arrived and confirm it.")}</p>
      <button type="button" class="btn" id="arriveBtn">${L("Confirm what arrived")}</button>` : "";
    if (coming.length) $("#arriveBtn").addEventListener("click", () => openLines(coming[0], "dept"));
    $("#myReqTitle").textContent = L(myDept() ? "My orders to the inventory" : "Requests to the store");
    const items = data.stock.filter(s => s.store === d && (s.active || isAdmin()));
    const missing = items.filter(s => s.active && s.inStock <= 0), low = items.filter(s => lowShelf(s) && s.inStock > 0);
    $("#stockMissing").hidden = !(missing.length || low.length);
    $("#stockMissing").innerHTML = (missing.length ? `<p><b class="bad">${L("Missing:")}</b> ${missing.map(s => `<span translate="no">${esc(s.name)}</span>`).join(", ")}</p>` : "") +
      (low.length ? `<p><b>${L("Running low:")}</b> ${low.map(s => `<span translate="no">${esc(s.name)}</span> (${fmt(s.inStock)}${s.unit ? " " + esc(s.unit) : ""})`).join(", ")}</p>` : "") +
      (canRequest() ? `<button type="button" class="btn btn-small" id="reqLowBtn">${L("Request these from the store")}</button>` : "");
    if ($("#reqLowBtn")) $("#reqLowBtn").addEventListener("click", () => openRequest([...missing, ...low].map(s => ({ id: s.id, qty: suggest(s) }))));
    const money = seesMoney();
    items.sort((a, b) => ((a.inStock <= 0) - (b.inStock <= 0)) * -1 || (lowShelf(b) - lowShelf(a)) || a.name.localeCompare(b.name));
    $("#stockList").innerHTML = items.length ? `<table class="stock-table"><thead><tr><th>${L("Item")}</th><th class="num">${L("On the shelf")}</th><th class="num">${L("Warn at")}</th>
      <th class="num">${L("In the store")}</th>${money ? `<th class="num">${L("Value (ETB)")}</th>` : ""}<th></th></tr></thead><tbody>` +
      items.map(s => `<tr class="${s.inStock <= 0 ? "out" : lowShelf(s) ? "low" : ""}${s.active ? "" : " off"}" data-id="${esc(s.id)}">
        <td><b translate="no">${esc(s.name)}</b>${unitOf(s)}</td>
        <td class="num"><b>${fmt(s.inStock)}</b>${s.inStock <= 0 ? ` <span class="pill st-cancelled">${L("missing")}</span>` : lowShelf(s) ? ` <span class="pill st-cancelled">${L("low")}</span>` : ""}${level(s.inStock, s.lowAt)}</td>
        <td class="num">${s.lowAt === "" ? "–" : fmt(s.lowAt)}</td>
        <td class="num">${fmt(s.warehouse)}</td>
        ${money ? `<td class="num">${s.buyPrice === "" ? "–" : fmt(round(Math.max(0, s.inStock) * s.buyPrice))}</td>` : ""}
        <td class="acts">${canRequest() && s.active ? `<button type="button" class="btn btn-small${s.inStock <= 0 || lowShelf(s) ? "" : " btn-ghost"}" data-ask="${esc(s.id)}">${L("Order")}</button> ` : ""}${canCountShelf() ? `<button type="button" class="btn btn-ghost btn-small" data-count="shelf">${L("Count")}</button>` : ""}</td>
      </tr>`).join("") + `</tbody></table>`
      : `<p class="none">${L(isStore() ? "No stock items yet. Add them in Store → New stock item." : "No stock items yet. The inventory person or the admin adds them.")}</p>`;
    bindCounts("#stockList");
    // one press on a row: the order to the inventory person opens with that item and a suggested amount
    $$("#stockList [data-ask]").forEach(b => b.addEventListener("click", () => { const it = data.stock.find(x => x.id === b.dataset.ask); openRequest([{ id: it.id, qty: suggest(it) }]); }));
    renderRequests($("#myRequests"), data.requests.filter(r => r.dept === d), "dept");
  }
  // Bring the shelf up to twice the warning level
  const suggest = s => Math.max(1, round((s.lowAt === "" ? 0 : s.lowAt) * 2 - Math.max(0, s.inStock)));

  function bindCounts(root) {
    $$(`${root} [data-count]`).forEach(b => b.addEventListener("click", async () => {
      const s = data.stock.find(x => x.id === b.closest("[data-id]").dataset.id);
      const place = b.dataset.count;
      const now = place === "warehouse" ? s.warehouse : s.inStock;
      const n = prompt(`${s.name} (${L(place === "warehouse" ? "store" : "shelf")}): ${L("how many are there now? (the system says")} ${fmt(now)})`, "");
      if (n === null || n.trim() === "") return;
      b.disabled = true;
      try { await A().api("stockCount", { id: s.id, counted: n.trim().replace(",", "."), place }); A().toast(L("Count saved.")); load(); }
      catch (err) { A().toast(err.message, true); b.disabled = false; }
    }));
  }

  // A list of requests: for the department (receive, cancel) or for the store (supply, refuse)
  function renderRequests(el, list, mode) {
    const order = { Requested: 0, Supplied: 1, Received: 2, Cancelled: 3 };
    list = list.slice().sort((a, b) => order[a.status] - order[b.status] || (mode === "store" && a.status === "Requested" ? b.ageMin - a.ageMin : a.ageMin - b.ageMin));
    const qty = (l, k) => (l[k] === "" || l[k] == null ? "" : fmt(l[k]));
    el.innerHTML = list.length ? list.map(r => {
      const acts = [];
      if (mode === "store" && isStore() && r.status === "Requested") acts.push(`<button type="button" class="btn btn-small" data-supply>🚚 ${L("Deliver")}</button>`,
        `<button type="button" class="link danger small" data-refuse>${L("Refuse")}</button>`);
      if (mode === "dept" && (isAdmin() || myDept() === r.dept) && r.status === "Supplied") acts.push(`<button type="button" class="btn btn-small" data-receive>${L("Received")}</button>`);
      if (mode === "dept" && (isAdmin() || myDept() === r.dept) && r.status === "Requested") acts.push(`<button type="button" class="link danger small" data-cancel>${L("Cancel request")}</button>`);
      return `<article class="card req st-${esc(r.status.toLowerCase())}" data-id="${esc(r.id)}">
        <header><b>${L(DEPTS[r.dept] || r.dept)}</b><span class="sub">${esc(r.by)} · ${esc(r.created)}</span><span class="pill">${esc(L(STATUS[r.status] || r.status))}</span></header>
        <table class="req-lines"><thead><tr><th>${L("Item")}</th><th class="num">${L("Asked")}</th><th class="num">${L("Given")}</th><th class="num">${L("Arrived")}</th></tr></thead><tbody>
        ${r.lines.map(l => `<tr class="${l.given !== "" && l.given < l.asked ? "low" : ""}${l.got !== "" && l.got !== l.given ? " bad-row" : ""}"><td translate="no">${esc(l.name)}${l.unit ? ` <span class="sub">${esc(l.unit)}</span>` : ""}</td>
          <td class="num">${qty(l, "asked")}</td><td class="num">${qty(l, "given")}</td><td class="num">${qty(l, "got")}</td></tr>`).join("")}</tbody></table>
        ${r.note ? `<p class="sub" translate="no">${L("Note")}: ${esc(r.note)}</p>` : ""}
        ${r.difference ? `<p class="bad">${L("Difference:")} <span translate="no">${esc(r.difference)}</span></p>` : ""}
        ${acts.length ? `<div class="kact">${acts.join("")}</div>` : ""}
      </article>`;
    }).join("") : `<p class="none">${L("No requests.")}</p>`;
    el.querySelectorAll("[data-supply]").forEach(b => b.addEventListener("click", () => openLines(reqOf(b), "supply")));
    el.querySelectorAll("[data-receive]").forEach(b => b.addEventListener("click", () => openLines(reqOf(b), "receive")));
    el.querySelectorAll("[data-cancel]").forEach(b => b.addEventListener("click", async () => {
      if (!confirm(L("Cancel this request?"))) return;
      try { data = await A().api("cancelRequest", { id: reqOf(b).id }); A().toast(L("Request cancelled.")); badges(); render(); } catch (err) { A().toast(err.message, true); }
    }));
    el.querySelectorAll("[data-refuse]").forEach(b => b.addEventListener("click", async () => {
      const reason = prompt(L("Why can't you supply it? (shown to them)"), "");
      if (reason === null) return;
      try { data = await A().api("cancelRequest", { id: reqOf(b).id, reason }); A().toast(L("Request refused.")); badges(); render(); } catch (err) { A().toast(err.message, true); }
    }));
  }
  const reqOf = b => data.requests.find(r => r.id === b.closest("[data-id]").dataset.id);
  const render = () => { if (view === "stock") renderStock(); if (STORE_VIEWS.includes(view)) renderStore(); };

  /* ---------- Store ---------- */
  // the store pages: goods, kitchen & bar requests, history (orders to suppliers: admin-po.js)
  window.SelamStore = { reload: () => load(true), data: () => data };
  function renderStore() {
    if (!data) return;
    $("#stockInBtn").hidden = !isStore();
    $("#stockAddBtn").hidden = !isStore();
    const open = data.requests.filter(r => r.status === "Requested");

    renderRequests($("#reqIncoming"), data.requests, "store");
    const items = data.stock.filter(s => s.active || isStore());
    const low = items.filter(lowStore);
    if (isStore()) { $("#storeLowBadge").hidden = !low.length; $("#storeLowBadge").textContent = low.length; }
    $("#storeMissing").hidden = !low.length;
    $("#storeMissing").innerHTML = low.length ? `<p><b class="bad">${L("To buy:")}</b> ${low.map(s => `<span translate="no">${esc(s.name)}</span> (${fmt(s.warehouse)}${s.unit ? " " + esc(s.unit) : ""})`).join(", ")}</p>
      ${["inventory", "admin"].includes(role()) ? `<button type="button" class="btn btn-small" id="orderLowBtn">🛒 ${L("Order what is low")}</button>` : ""}` : "";
    const olb = $("#orderLowBtn");
    if (olb) olb.addEventListener("click", () => dispatchEvent(new CustomEvent("store:orderlow")));
    const money = seesMoney() || role() === "inventory";
    items.sort((a, b) => (lowStore(b) - lowStore(a)) || a.store.localeCompare(b.store) || a.name.localeCompare(b.name)); // low first: to order
    $("#storeList").innerHTML = items.length ? `<table class="stock-table"><thead><tr><th>${L("Item")}</th><th>${L("Used by")}</th><th class="num">${L("In the store")}</th>
      <th class="num">${L("Warn at")}</th><th class="num">${L("On the shelf")}</th>${money ? `<th class="num">${L("Buying price")}</th><th class="num">${L("Value (ETB)")}</th>` : ""}<th></th></tr></thead><tbody>` +
      items.map(s => `<tr class="${lowStore(s) ? "low" : ""}${s.active ? "" : " off"}" data-id="${esc(s.id)}">
        <td><b translate="no">${esc(s.name)}</b>${unitOf(s)}${s.active ? "" : ` <span class="pill">${L("not in use")}</span>`}</td>
        <td>${L(DEPTS[s.store] || s.store)}</td>
        <td class="num"><b>${fmt(s.warehouse)}</b>${lowStore(s) ? ` <span class="pill st-cancelled">${L("low")}</span>` : ""}${level(s.warehouse, s.storeLowAt)}</td>
        <td class="num">${s.storeLowAt === "" ? "–" : fmt(s.storeLowAt)}</td>
        <td class="num">${fmt(s.inStock)}</td>
        ${money ? `<td class="num">${s.buyPrice === "" ? "–" : fmt(s.buyPrice)}</td><td class="num">${s.buyPrice === "" ? "–" : fmt(round(Math.max(0, s.warehouse + s.inStock) * s.buyPrice))}</td>` : ""}
        <td class="acts">${isStore() ? `<button type="button" class="btn btn-ghost btn-small" data-count="warehouse">${L("Count")}</button><button type="button" class="link small" data-edit>${L("Edit")}</button>` : ""}</td>
      </tr>`).join("") + `</tbody></table>`
      : `<p class="none">${L(isStore() ? "No stock items yet. Press “New stock item” to add what you keep in the store." : "No stock items yet.")}</p>`;
    bindCounts("#storeList");
    $$("#storeList [data-edit]").forEach(b => b.addEventListener("click", () => openStockItem(data.stock.find(x => x.id === b.closest("[data-id]").dataset.id))));
    $("#stockMoves").innerHTML = data.moves.length ? `<table><thead><tr><th>${L("Time")}</th><th>${L("Where")}</th><th>${L("Item")}</th><th class="num">${L("Change")}</th><th class="num">${L("After")}</th><th>${L("Why")}</th><th>${L("Order / invoice")}</th><th>${L("By")}</th></tr></thead><tbody>` +
      data.moves.map(m => `<tr class="${m.reason === "Count" && m.change < 0 ? "low" : ""}"><td>${esc(m.time)}</td><td>${L(PLACES[m.store] || m.store)}</td><td translate="no">${esc(m.name)}</td>
        <td class="num">${m.change > 0 ? "+" : ""}${fmt(m.change)}</td><td class="num">${fmt(m.after)}</td><td>${esc(L(REASONS[m.reason] || m.reason))}</td><td translate="no">${esc(m.ref)}</td><td translate="no">${esc(m.by)}</td></tr>`).join("") + `</tbody></table>`
      : `<p class="none">${L("Nothing yet.")}</p>`;
  }

  /* ---------- Rows of "item + how many" (delivery, request) ---------- */
  // withPrice: a delivery row also has the price paid for one unit (filled in with the last price) and the line total
  function itemRow(items, line, withPrice) {
    const div = document.createElement("div");
    div.className = "stock-row" + (withPrice ? " priced" : "");
    div.innerHTML = `<select aria-label="${esc(L("Item"))}"><option value="">${L("Choose…")}</option>${items.slice().sort((a, b) => a.name.localeCompare(b.name))
      .map(s => `<option value="${esc(s.id)}">${esc(s.name)}${s.unit ? ` (${esc(s.unit)})` : ""}</option>`).join("")}</select>
      <input type="number" min="0" step="any" inputmode="decimal" data-qty placeholder="${esc(L("How many"))}" aria-label="${esc(L("How many"))}">
      ${withPrice ? `<input type="number" min="0" step="any" inputmode="decimal" data-price placeholder="${esc(L("Price per unit"))}" aria-label="${esc(L("Price per unit (ETB)"))}"><b class="line-total">–</b>` : ""}
      <button type="button" class="icon" aria-label="${esc(L("Remove"))}">✕</button>`;
    const sel = div.querySelector("select"), qty = div.querySelector("[data-qty]"), price = div.querySelector("[data-price]");
    if (line) { sel.value = line.id; qty.value = line.qty; }
    if (withPrice) {
      const paint = () => {
        const t = (+String(qty.value).replace(",", ".") || 0) * (+String(price.value).replace(",", ".") || 0);
        div.querySelector(".line-total").textContent = t > 0 ? fmt(Math.round(t * 100) / 100) : "–";
        const box = div.parentNode;
        if (box && $("#stockInTotal")) $("#stockInTotal").textContent = "ETB " + fmt(Math.round([...box.children].reduce((n, r) => n + (+String(r.querySelector("[data-qty]").value).replace(",", ".") || 0) * (+String((r.querySelector("[data-price]") || {}).value || "").replace(",", ".") || 0), 0) * 100) / 100);
      };
      sel.addEventListener("change", () => { const s = items.find(x => x.id === sel.value); if (s && s.buyPrice !== "" && s.buyPrice != null && !price.value) price.value = s.buyPrice; paint(); });
      qty.addEventListener("input", paint); price.addEventListener("input", paint);
    }
    div.querySelector("button").addEventListener("click", () => { const box = div.parentNode; div.remove(); if (!box.children.length) box.appendChild(itemRow(items, null, withPrice)); if (withPrice && $("#stockInTotal")) box.firstChild.querySelector("[data-qty]").dispatchEvent(new Event("input")); });
    return div;
  }
  const readRows = box => [...box.children].map(r => ({ id: r.querySelector("select").value, qty: +String(r.querySelector("[data-qty]").value).replace(",", "."),
    price: r.querySelector("[data-price]") ? +String(r.querySelector("[data-price]").value).replace(",", ".") : undefined })).filter(l => l.id || l.qty);

  // Delivery received (into the store)
  const stockInForm = $("#stockInForm");
  const activeItems = () => data.stock.filter(s => s.active);
  $("#stockInBtn").addEventListener("click", async () => {
    if (!data) await load();
    if (!activeItems().length) { A().toast(L("Add the stock items first (New stock item)."), true); return; }
    $("#stockInRows").innerHTML = "";
    $("#stockInRows").appendChild(itemRow(activeItems(), null, true));
    $("#stockInTotal").textContent = "ETB 0";
    stockInForm.elements.ref.value = "";
    $("#stockInMsg").textContent = "";
    $("#stockInModal").showModal();
  });
  $("#stockInMore").addEventListener("click", () => $("#stockInRows").appendChild(itemRow(activeItems(), null, true)));
  stockInForm.addEventListener("submit", async e => {
    e.preventDefault();
    const lines = readRows($("#stockInRows"));
    if (!lines.length || lines.some(l => !l.id || !(l.qty > 0))) { $("#stockInMsg").textContent = L("Choose the item and enter how many arrived, on every row."); return; }
    if (lines.some(l => !(l.price > 0))) { $("#stockInMsg").textContent = L("Write the price paid for one unit, on every row."); return; }
    try {
      await A().api("stockIn", { lines, ref: stockInForm.elements.ref.value.trim() });
      $("#stockInModal").close();
      A().toast(L("Added to the store."));
      load();
    } catch (err) { $("#stockInMsg").textContent = err.message; }
  });

  // Request from the store (bar, kitchen)
  const reqForm = $("#reqForm");
  const deptItems = () => data.stock.filter(s => s.active && s.store === (myDept() || dept));
  // A request row: an item of the bar's (or kitchen's) list, or "something else" written by hand
  function reqRow(line) {
    const div = itemRow(deptItems(), line), sel = div.querySelector("select");
    sel.insertAdjacentHTML("beforeend", `<option value="__other">✏️ ${esc(L("Something else (write it)"))}</option>`);
    const other = document.createElement("span"); other.className = "req-other"; other.hidden = true;
    other.innerHTML = `<input data-oname maxlength="60" placeholder="${esc(L("What do you need?"))}" aria-label="${esc(L("What do you need?"))}"><input data-ounit maxlength="15" placeholder="${esc(L("Unit (kg, bottle…)"))}" aria-label="${esc(L("Unit"))}">`;
    sel.after(other);
    sel.addEventListener("change", () => { other.hidden = sel.value !== "__other"; if (!other.hidden) other.querySelector("input").focus(); });
    return div;
  }
  const readReqRows = () => [...$("#reqRows").children].map(r => {
    const v = r.querySelector("select").value, qty = +String(r.querySelector("[data-qty]").value).replace(",", ".");
    return v === "__other" ? { id: "", name: r.querySelector("[data-oname]").value.trim(), unit: r.querySelector("[data-ounit]").value.trim(), qty, other: true } : { id: v, qty };
  }).filter(l => l.id || l.other || l.qty);
  function openRequest(lines) {
    $("#reqRows").innerHTML = "";
    (lines && lines.length ? lines : [null]).forEach(l => $("#reqRows").appendChild(reqRow(l)));
    reqForm.elements.note.value = "";
    $("#reqMsg").textContent = "";
    $("#reqModal").showModal();
  }
  const askStore = async () => { if (!data) await load(); if (data) openRequest(); };
  $("#reqBtn").addEventListener("click", askStore);
  $$(".ask-store").forEach(b => b.addEventListener("click", askStore)); // also on the Bar and Kitchen screens
  $("#reqMore").addEventListener("click", () => $("#reqRows").appendChild(reqRow()));
  reqForm.addEventListener("submit", async e => {
    e.preventDefault();
    const lines = readReqRows();
    if (!lines.length || lines.some(l => !(l.id || l.name) || !(l.qty > 0))) { $("#reqMsg").textContent = L("Choose the item (or write it) and enter how many you need, on every row."); return; }
    try {
      data = await A().api("requestStock", { lines, note: reqForm.elements.note.value.trim(), dept: myDept() || dept });
      $("#reqModal").close();
      A().toast(L(myDept() ? "Order sent to the inventory person." : "Request sent to the store."));
      badges(); render();
    } catch (err) { $("#reqMsg").textContent = err.message; }
  });

  // Supply (store) or confirm what arrived (bar, kitchen): one number per line
  let linesReq = null, linesMode = "";
  function openLines(r, mode) {
    linesReq = r; linesMode = mode;
    const supply = mode === "supply";
    $("#linesTitle").textContent = `${L(supply ? "Deliver" : "Received")} · ${L(DEPTS[r.dept])}`;
    $("#linesHelp").textContent = L(supply ? "Enter what you hand over. Less than asked is fine; 0 when there is none." : "Count what really arrived and correct the numbers if needed.");
    $("#linesColA").textContent = L(supply ? "Asked" : "Given");
    $("#linesColB").textContent = L(supply ? "Hand over" : "Arrived");
    $("#linesOk").textContent = L(supply ? "Delivered · take out of the store" : "Confirm");
    $("#linesRows").innerHTML = r.lines.map(l => {
      const s = data.stock.find(x => x.id === l.id);
      const base = supply ? l.asked : l.given;
      const def = supply ? (s ? Math.min(l.asked, Math.max(0, s.warehouse)) : l.asked) : l.given; // a hand-written item: what was asked
      return `<tr data-id="${esc(l.id)}" data-name="${esc(l.name)}"><td translate="no">${esc(l.name)}${l.unit ? ` <span class="sub">${esc(l.unit)}</span>` : ""}${supply && s ? `<br><span class="sub">${L("In the store")}: ${fmt(s.warehouse)}</span>` : ""}</td>
        <td class="num">${fmt(base)}</td><td class="num"><input type="number" min="0" step="any" inputmode="decimal" value="${esc(def)}" class="qty-in" data-base="${esc(base)}">${supply ? "" : `<br><span class="rcv-diff small" data-diff></span>`}</td></tr>`;
    }).join("");
    // receiving: each line says at once whether it matches what was sent, or how much less / more arrived
    const mark = () => $$("#linesRows tr").forEach(tr => {
      const inp = tr.querySelector("input"), out = tr.querySelector("[data-diff]");
      if (!out) return;
      const d = Math.round(((+String(inp.value).replace(",", ".") || 0) - (+inp.dataset.base || 0)) * 1000) / 1000;
      out.textContent = d === 0 ? `✓ ${L("as sent")}` : d < 0 ? `${fmt(-d)} ${L("less than sent")}` : `${fmt(d)} ${L("more than sent")}`;
      out.className = "rcv-diff small " + (d === 0 ? "ok" : d < 0 ? "less" : "more");
    });
    if (!supply) { $$("#linesRows input").forEach(i => i.addEventListener("input", mark)); mark(); }
    $("#linesMsg").textContent = "";
    $("#linesModal").showModal();
  }
  $("#linesForm").addEventListener("submit", async e => {
    e.preventDefault();
    const lines = $$("#linesRows tr").map(tr => ({ id: tr.dataset.id, name: tr.dataset.name, qty: +String(tr.querySelector("input").value).replace(",", ".") || 0, base: +tr.querySelector("input").dataset.base || 0 }));
    // a different amount: said once more before it is saved (the admin, the manager and finance are told)
    const off = linesMode === "supply" ? [] : lines.filter(l => Math.abs(l.qty - l.base) > 1e-9);
    if (off.length && !confirm(`${L("Not what was sent:")}\n${off.map(l => `${l.name}: ${L("sent")} ${fmt(l.base)}, ${L("arrived")} ${fmt(l.qty)}`).join("\n")}\n\n${L("Save it like this? The manager is told about the difference.")}`)) return;
    try {
      data = await A().api(linesMode === "supply" ? "supplyRequest" : "receiveRequest", { id: linesReq.id, lines });
      $("#linesModal").close();
      A().toast(L(linesMode === "supply" ? "Supplied. They confirm when it arrives." : off.length ? "Saved with the difference. The manager is told." : "Thank you. The shelf is updated."));
      badges(); render();
    } catch (err) { $("#linesMsg").textContent = err.message; }
  });

  // Stock item (admin, inventory; only the admin sets buying prices)
  const stockItemForm = $("#stockItemForm");
  let editing = null;
  function openStockItem(s) {
    editing = s || null;
    $("#stockItemTitle").textContent = L(s ? "Edit stock item" : "New stock item");
    const f = stockItemForm.elements;
    f.name.value = s ? s.name : ""; f.unit.value = s ? s.unit : ""; f.store.value = s ? s.store : "bar";
    f.lowAt.value = s && s.lowAt !== "" ? s.lowAt : ""; f.storeLowAt.value = s && s.storeLowAt !== "" ? s.storeLowAt : "";
    f.buyPrice.value = s && s.buyPrice !== "" && s.buyPrice != null ? s.buyPrice : "";
    $("#buyPriceField").hidden = !isAdmin();
    f.active.checked = s ? s.active : true;
    $("#stockItemMsg").textContent = "";
    $("#stockItemModal").showModal();
  }
  $("#stockAddBtn").addEventListener("click", () => openStockItem(null));
  stockItemForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = stockItemForm.elements;
    try {
      await A().api("saveStockItem", { id: editing ? editing.id : "", store: f.store.value, name: f.name.value, unit: f.unit.value,
        lowAt: f.lowAt.value, storeLowAt: f.storeLowAt.value, buyPrice: f.buyPrice.value, active: f.active.checked });
      $("#stockItemModal").close();
      A().toast(L("Saved."));
      load();
    } catch (err) { $("#stockItemMsg").textContent = err.message; }
  });

  /* ---------- Events from admin.js ---------- */
  addEventListener("admin:start", () => {
    stockTab();
    data = null; seen = null; view = "";
    clearInterval(timer);
    if (!usesStock()) return;
    load(true);
    // The store, the bar and the kitchen keep an eye on requests; the others refresh while the page is open
    setupStoreAlerts();
    timer = setInterval(() => {
      if (document.hidden && role() !== "inventory") return; // the store keeps listening in the background, for the alerts
      if (["inventory", "barista", "kitchen"].includes(role()) || view === "stock" || STORE_VIEWS.includes(view)) load(true);
    }, 30000);
  });
  addEventListener("admin:view", e => {
    stockTab();
    view = e.detail;
    if (view === "stock" || STORE_VIEWS.includes(view)) { render(); load(); }
  });
  addEventListener("admin:stop", () => { clearInterval(timer); data = null; seen = null; view = ""; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (A() && A().session() && data) render(); }, 0)));
})();
