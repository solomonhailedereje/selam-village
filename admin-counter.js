/* Selam Village admin: orders taken at the butcher counter (butcher cashier, admin).
   A customer orders meat at the counter and either pays at once (take away, or brought to their table) or puts it on
   their table to pay later: then the waiter of that table answers for it, just like their own order (it shows in a
   different colour on the waiter's screen, so they are not surprised). The butcher counter prepares it as usual. */
(function () {
  "use strict";
  const A = () => window.SelamAdmin;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => A().esc(s), L = s => A().L(s);
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const etb = n => (A().lang() === "am" ? `${fmt(n)} ብር` : `ETB ${fmt(n)}`);

  let menu = null, waiters = [], floor = null, cart = [], payNow = true, method = "Cash", vat = 15;
  const isOn = () => !$('.view[data-view="counter"]').hidden;
  const dishName = d => (A().lang() === "am" ? d.am || d.en : d.en || d.am);
  const roomName = r => (A().lang() === "am" ? r.am || r.name : r.name);
  const tableText = label => {
    if (label === "Counter") return L("No table");
    const i = label.lastIndexOf("-"), r = floor && floor.layout.rooms.find(x => x.code === label.slice(0, i));
    return r ? `${roomName(r)} · ${label.slice(i + 1)}` : label;
  };
  const hostOf = label => (floor && floor.joins && floor.joins[label]) || label;
  // the waiter already serving this table (an open bill), if any
  const servedBy = label => {
    const t = floor && floor.tickets.find(x => x.Status === "Open" && x.Table === hostOf(label) && x.Waiter);
    return t ? t.Waiter : "";
  };

  async function load() {
    try {
      const [m, f] = await Promise.all([A().api("floorMenu"), A().api("listTable")]);
      menu = m.menu.filter(d => d.station === "butcher");
      waiters = m.waiters || [];
      floor = f; vat = f.vat || 15;
      render();
    } catch (err) { $("#ctrMsg").textContent = err.message; }
  }

  function render() {
    if (!menu) return;
    $$("#ctrWhen [data-now]").forEach(b => { const on = (b.dataset.now === "1") === payNow; b.classList.toggle("active", on); b.setAttribute("aria-pressed", on); });
    // tables, by room; take away only when paid now
    const sel = $("#ctrTable"), keep = sel.value;
    sel.innerHTML = `<option value="">${L(payNow ? "Take away (no table)" : "No table yet: the waiter adds it")}</option>` +
      floor.layout.rooms.map(r => `<optgroup label="${esc(roomName(r))}">${Array.from({ length: r.tables }, (_, i) => `${r.code}-${i + 1}`)
        .map(l => `<option value="${esc(l)}">${esc(tableText(l))}${servedBy(l) ? ` (${esc(servedBy(l))})` : ""}</option>`).join("")}</optgroup>`).join("");
    sel.value = keep;
    renderWaiter();
    $("#ctrMenu").innerHTML = menu.map(d => `<button type="button" class="bulk-prod" data-d="${esc(d.id)}"><b translate="no">${esc(dishName(d))}</b><small>${etb(d.price)}${d.byKg ? " / kg" : ""}</small></button>`).join("")
      || `<p class="none">${L("No butcher dishes on the menu.")}</p>`;
    $$("#ctrMenu [data-d]").forEach(b => b.addEventListener("click", () => {
      const d = menu.find(x => x.id === b.dataset.d), have = cart.find(c => c.id === d.id);
      if (have) have.qty += d.byKg ? 0.5 : 1; else cart.push({ id: d.id, qty: d.byKg ? 1 : 1, note: "" });
      renderCart();
    }));
    $("#ctrMethod").innerHTML = ["Cash", "telebirr", "Card / bank"].map(m => `<button type="button" data-m="${esc(m)}" class="${m === method ? "active" : ""}">${L(m)}</button>`).join("");
    $$("#ctrMethod [data-m]").forEach(b => b.addEventListener("click", () => { method = b.dataset.m; render(); }));
    $("#ctrMethod").hidden = !payNow;
    $("#ctrSave").textContent = L(payNow ? "Paid · send to the butcher" : "Put on the table · send to the butcher");
    renderCart();
    renderList();
  }
  // who looks after it: chosen right away (the waiter serving the chosen table is suggested); the table can come later
  let pickedWaiter = "";
  function renderWaiter() {
    const t = $("#ctrTable").value, el = $("#ctrWaiter"), serving = t ? servedBy(t) : "";
    if (payNow && !t) { el.innerHTML = `<p class="sub small">${L("The customer takes the meat with them.")}</p>`; return; }
    const pick = pickedWaiter || serving;
    el.innerHTML = `<label class="field"><span>${L(payNow ? "Waiter who brings it (optional)" : "Waiter who looks after this order")}</span>
      <select id="ctrWaiterSel"><option value="">${L("Choose")}</option>${waiters.map(w => `<option ${w === pick ? "selected" : ""}>${esc(w)}</option>`).join("")}</select></label>
      ${serving ? `<p class="sub small">🧑‍🍳 ${L("Serving this table now")}: <b translate="no">${esc(serving)}</b></p>` : ""}
      ${!payNow && !t ? `<p class="sub small">${L("The waiter puts it on the right table from their screen.")}</p>` : ""}`;
    $("#ctrWaiterSel").addEventListener("change", e => { pickedWaiter = e.target.value; });
  }
  function renderCart() {
    const el = $("#ctrLines");
    el.innerHTML = cart.map((c, i) => {
      const d = menu.find(x => x.id === c.id);
      return `<div class="ctr-line" data-i="${i}"><span translate="no">${esc(dishName(d))}</span>
        <span class="qty"><button type="button" class="icon" data-q="-1" aria-label="${esc(L("Less"))}">−</button><b>${fmt(c.qty)}${d.byKg ? " kg" : ""}</b><button type="button" class="icon" data-q="1" aria-label="${esc(L("More"))}">＋</button></span>
        <span class="num">${etb(c.qty * d.price)}</span></div>`;
    }).join("") || `<p class="none small">${L("Tap a dish above.")}</p>`;
    $$("#ctrLines [data-q]").forEach(b => b.addEventListener("click", () => {
      const c = cart[+b.closest("[data-i]").dataset.i], d = menu.find(x => x.id === c.id);
      c.qty = Math.round((c.qty + (+b.dataset.q) * (d.byKg ? 0.5 : 1)) * 2) / 2;
      if (c.qty <= 0) cart.splice(cart.indexOf(c), 1);
      renderCart();
    }));
    const sub = cart.reduce((n, c) => n + c.qty * menu.find(x => x.id === c.id).price, 0);
    $("#ctrSub").textContent = etb(sub);
    $("#ctrVatLbl").textContent = `${L("VAT")} ${vat}%`;
    $("#ctrVat").textContent = etb(Math.round(sub * vat) / 100);
    $("#ctrTotal").textContent = etb(Math.round(sub * (100 + vat)) / 100);
  }
  // A receipt (paid) or an order slip (on the table's bill), with the company's logo, TIN and VAT number
  function printTicket(t) {
    const sub = +t["Butcher total"] || 0, v = Math.round(sub * vat) / 100, paid = +t["Butcher paid"] > 0 && !(sub - +t["Butcher paid"] > 0.004);
    const line = l => `<tr><td>${l.kg ? `${fmt(l.qty)} kg` : `${fmt(l.qty)} ×`}</td><td>${esc(l.en || l.am)}${l.kg ? ` @ ${fmt(l.price)}` : ""}</td><td>${fmt(l.sum != null ? l.sum : l.qty * l.price)}</td></tr>`;
    window.SelamReceipt.print(floor && floor.company, { doc: `${L(paid ? "Receipt" : "Order slip · on the bill")} · ${L("Butcher counter")}`,
      meta: [[L("Order no."), String(t.Code).replace(/^T-/, "")], [L("Date"), String(t.Received)], [L("Table"), tableText(t.Table)],
        [L("Waiter"), t.Table === "Counter" && paid ? "" : t.Waiter], [L("Cashier"), (A().session() || {}).name]],
      body: `<table>${t.items.map(line).join("")}
        <tr class="s"><td></td><td>${esc(L("Subtotal"))}</td><td>${fmt(sub)} ETB</td></tr>
        <tr><td></td><td>${esc(L("VAT"))} ${vat}%</td><td>${fmt(v)} ETB</td></tr>
        <tr class="t"><td></td><td>${esc(L(paid ? "Total paid" : "Total to pay"))}</td><td>${fmt(Math.round((sub + v) * 100) / 100)} ETB</td></tr></table>
        ${paid ? `<p>${esc(L("Paid"))}: ${esc(L(t["Butcher payment"] || ""))}</p>` : `<p>${esc(L("To pay with the table's bill."))}</p>`}` });
  }
  // today's counter orders
  function renderList() {
    const mine = floor.tickets.filter(t => t["Placed by"] && t.Status !== "Cancelled").slice(0, 30);
    $("#ctrList").innerHTML = mine.length ? `<div class="table-wrap"><table class="money-table"><thead><tr><th>${L("Time")}</th><th>${L("Table")}</th><th>${L("What")}</th><th>${L("Waiter")}</th><th class="num">${L("Total")}</th><th>${L("Payment")}</th><th></th></tr></thead><tbody>
      ${mine.map(t => { const tot = Math.round((+t["Butcher total"]) * (100 + vat)) / 100, paid = +t["Butcher paid"] > 0 && !(+t["Butcher total"] - +t["Butcher paid"] > 0.004);
        return `<tr><td>${esc(String(t.Received).slice(11, 16) || "")}</td><td translate="no">${esc(tableText(t.Table))}</td><td translate="no">${t.items.map(l => esc(`${l.kg ? l.qty + " kg" : l.qty + " ×"} ${A().lang() === "am" ? l.am || l.en : l.en || l.am}`)).join("<br>")}</td>
          <td translate="no">${t.Status === "Paid" && t.Table === "Counter" ? "–" : esc(t.Waiter)}</td><td class="num">${fmt(tot)}</td><td>${paid ? `<span class="ok">✓ ${esc(L(t["Butcher payment"] || "Paid"))}</span>` : `<span class="warn-text">${L(t.Table === "Counter" ? "On the bill · no table yet" : "On the table")}</span>`}</td>
          <td><button type="button" class="link small" data-print="${esc(t.Code)}">🖨 ${L("Print")}</button></td></tr>`; }).join("")}
      </tbody></table></div>` : `<p class="none">${L("No counter orders today.")}</p>`;
    $$("#ctrList [data-print]").forEach(b => b.addEventListener("click", () => printTicket(floor.tickets.find(t => String(t.Code) === b.dataset.print))));
  }

  $$("#ctrWhen [data-now]").forEach(b => b.addEventListener("click", () => { payNow = b.dataset.now === "1"; render(); }));
  $("#ctrTable").addEventListener("change", () => { pickedWaiter = ""; renderWaiter(); });
  $("#ctrForm").addEventListener("submit", async e => {
    e.preventDefault();
    $("#ctrMsg").textContent = "";
    const table = $("#ctrTable").value, ws = $("#ctrWaiterSel"), waiter = ws ? ws.value : "";
    if (!cart.length) { $("#ctrMsg").textContent = L("Tap a dish above."); return; }
    if (!payNow && !waiter) { $("#ctrMsg").textContent = L("Choose the waiter who looks after this order."); ws && ws.focus(); return; }
    const total = $("#ctrTotal").textContent;
    if (payNow && !confirm(`${total} (${L("VAT included")}), ${L(method)}. ${L("Has the money been received?")}`)) return;
    const btn = $("#ctrSave");
    btn.disabled = true;
    try {
      const d = await A().api("placeTable", { table, waiter, payNow, method, notes: $("#ctrForm").elements.notes.value, items: cart.map(c => ({ id: c.id, qty: c.qty })) });
      const t = d.ticket;
      if ($("#ctrForm").elements.print.checked) printTicket(t);
      A().toast(payNow ? `${L("Paid")}: ${total} · ${L("sent to the butcher")}` : `${t.Table === "Counter" ? L("No table yet") : `${L("On the table")} ${tableText(t.Table)}`} · ${L("Waiter")}: ${t.Waiter}`);
      cart = []; pickedWaiter = ""; $("#ctrForm").elements.notes.value = ""; $("#ctrTable").value = "";
      await load();
    } catch (err) { $("#ctrMsg").textContent = err.message; }
    btn.disabled = false;
  });

  addEventListener("admin:view", e => { if (e.detail === "counter") load(); });
  addEventListener("admin:stop", () => { menu = null; floor = null; cart = []; payNow = true; method = "Cash"; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (menu && isOn()) render(); }, 0)));
})();
