/* Admin page: meat.
   - Meat bought (owner, admin): the animals bought — ox, goat, lamb — how many and the price of one; counted in the month's expenses.
   - Bulk sales (butcher cashier, admin): meat supply customers buy whole sheep, whole goats or parts of an ox; VAT 15% on top.
   Loaded before admin.js. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  const role = () => (A().session() || {}).role;
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const etb = n => `ETB ${fmt(n)}`;
  const round = n => Math.round(n * 100) / 100;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const thisMonth = () => today().slice(0, 7);
  const shiftMonth = (m, n) => { const d = new Date(m + "-15T12:00:00"); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
  const monthName = m => { if (A().lang() === "am" && window.EthCal) return EthCal.month(m); try { return new Date(m + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }); } catch (_) { return m; } };

  /* ================= Meat bought (owner, admin) ================= */
  const ANIMAL_ICON = { Ox: "🐂", Goat: "🐐", Lamb: "🐑" };
  let meat = null, meatMonth = thisMonth(), animal = "Ox";
  async function loadMeat() {
    try { meat = (await A().api("listMeatBuys", { month: meatMonth })).meat; } catch (err) { $("#meatList").innerHTML = `<p class="none error">${esc(err.message)}</p>`; return; }
    renderMeat();
  }
  function paintAnimals() {
    $("#meatAnimal").innerHTML = ["Ox", "Goat", "Lamb"].map(a => `<button type="button" data-a="${a}" class="${a === animal ? "active" : ""}" aria-pressed="${a === animal}"><span aria-hidden="true">${ANIMAL_ICON[a]}</span> ${esc(L(a))}</button>`).join("");
    $$("#meatAnimal [data-a]").forEach(b => b.addEventListener("click", () => { animal = b.dataset.a; paintAnimals(); $("#meatForm").elements.count.focus(); }));
  }
  function meatTotal() {
    const f = $("#meatForm").elements, t = (+f.count.value || 0) * (+f.price.value || 0);
    $("#meatTotal").textContent = t > 0 ? etb(t) : "–";
  }
  /* ---- The owner's buying plan (market days: Wednesday, Friday, Sunday) ---- */
  let plan = null;
  const WD = { Sunday: "Sunday", Monday: "Monday", Tuesday: "Tuesday", Wednesday: "Wednesday", Thursday: "Thursday", Friday: "Friday", Saturday: "Saturday" };
  async function loadPlan() {
    try { plan = (await A().api("buyPlan")).plan; renderPlan(); } catch (err) { $("#planDays").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }
  function renderPlan() {
    const t = plan.today, when = d => (d === t ? L("Today") : d === addDays(t, 1) ? L("Tomorrow") : d);
    const n = plan.days.length + plan.late.length;
    $("#planBadge").hidden = !n; $("#planBadge").textContent = n;
    $("#planNext").innerHTML = `<b>🗓 ${L("Next market days")}:</b> ${plan.next.map(d => `<b>${L(WD[d.weekday])}</b> ${d.day === t ? `(${L("today")})` : esc(d.day)}`).join(" · ")}`;
    const need = p => [p.sheep ? `<span class="buy-chip">🐑 <b>${fmt(p.sheep)}</b> ${A().lang() === "am" && p.sheep > 1 ? "በጎች" : L("sheep")}</span>` : "",
      p.goat ? `<span class="buy-chip">🐐 <b>${fmt(p.goat)}</b> ${L(p.goat === 1 ? "goat" : "goats")}</span>` : "",
      p.oxen ? `<span class="buy-chip">🐂 <b>${fmt(p.oxen)}</b> ${L(p.oxen === 1 ? "ox" : "oxen")}${p.oxKg ? ` <small>(${p.oxWhole ? `${fmt(p.oxWhole)} ${L("whole")} + ` : ""}${fmt(p.oxKg)} kg ${L("of parts")})</small>` : ""}</span>` : ""].join("");
    const orders = list => `<ul class="plan-orders">${list.map(o => `<li><b translate="no">${esc(o.customer)}</b> · ${esc(o.items)} · ${L("delivery")} <b>${esc(when(o.deliver))}</b>${o.paid ? ` · <span class="ok">${L("paid")}</span>` : ""}</li>`).join("")}</ul>`;
    $("#planDays").innerHTML = (plan.late.length ? `<div class="card plan-day is-late"><h3>⚠ ${L("No market day left before delivery: buy as soon as possible")}</h3>${orders(plan.late)}</div>` : "") +
      (plan.days.length ? plan.days.map(p => `<div class="card plan-day${p.day === t ? " is-today" : ""}"><h3>${L("Buy on")} ${L(WD[p.weekday])} · ${esc(when(p.day))}</h3>
        <div class="buy-need">${need(p) || `<span class="sub">${L("Nothing to buy")}</span>`}</div>${orders(p.orders)}</div>`).join("")
      : `<p class="none">${L("No bulk orders waiting. Orders for a day made at the butcher counter show here.")}</p>`);
    $("#oxForm").elements.kg.value = plan.oxYield;
  }
  $("#oxForm").addEventListener("submit", async e => {
    e.preventDefault();
    try { plan = (await A().api("saveOxYield", { kg: e.target.elements.kg.value })).plan; renderPlan(); A().toast(L("Saved.")); } catch (err) { A().toast(err.message, true); }
  });
  addEventListener("admin:start", () => { if (["owner", "admin"].includes(role())) A().api("buyPlan").then(d => { plan = d.plan; const n = plan.days.length + plan.late.length; $("#planBadge").hidden = !n; $("#planBadge").textContent = n; }).catch(() => {}); });

  function renderMeat() {
    $("#meatMonth").textContent = monthName(meatMonth);
    $("#meatNext").disabled = meatMonth >= thisMonth();
    const f = $("#meatForm").elements;
    if (!f.day.value || f.day.value.slice(0, 7) !== meatMonth) f.day.value = meatMonth === thisMonth() ? today() : meatMonth + "-01";
    paintAnimals();
    $("#meatTiles").innerHTML = meat.summary.map(s => `<div class="rep-tile"><span class="lbl"><span aria-hidden="true">${ANIMAL_ICON[s.animal]}</span> ${esc(L(s.animal))}</span>
        <b class="rep-num">${fmt(s.count)}</b><span class="sub small">${etb(s.total)}</span></div>`).join("") +
      `<div class="rep-tile"><span class="lbl">${esc(L("Total spent on meat"))}</span><b class="rep-num"><small class="u">ETB</small> ${fmt(meat.total)}</b></div>`;
    $("#meatList").innerHTML = meat.rows.length ? `<div class="table-wrap"><table class="money-table"><thead><tr><th>${L("Date")}</th><th>${L("Animal")}</th><th class="num">${L("How many")}</th>
        <th class="num">${L("Price of one")}</th><th class="num">${L("Total")}</th><th>${L("Supplier")}</th><th></th></tr></thead><tbody>
      ${meat.rows.map(r => `<tr data-id="${esc(r.id)}"><td>${esc(r.day)}</td><td><span aria-hidden="true">${ANIMAL_ICON[r.animal] || ""}</span> ${esc(L(r.animal))}</td><td class="num">${fmt(r.count)}${r.kg ? ` <span class="sub small">(${fmt(r.kg)} kg)</span>` : ""}</td>
        <td class="num">${fmt(r.price)}</td><td class="num"><b>${fmt(r.total)}</b></td><td translate="no">${esc(r.supplier)}${r.note ? ` <span class="sub small">${esc(r.note)}</span>` : ""}</td>
        <td class="staff-acts"><button type="button" class="link danger" data-del>${L("Delete")}</button></td></tr>`).join("")}
      </tbody><tfoot><tr><td colspan="4">${L("Total")}</td><td class="num">${etb(meat.total)}</td><td colspan="2"></td></tr></tfoot></table></div>`
      : `<p class="none">${L("No animals bought this month yet.")}</p>`;
    $$("#meatList [data-del]").forEach(b => b.addEventListener("click", async () => {
      if (!confirm(L("Delete this purchase?"))) return;
      try { meat = (await A().api("deleteMeatBuy", { id: b.closest("[data-id]").dataset.id, month: meatMonth })).meat; renderMeat(); } catch (err) { A().toast(err.message, true); }
    }));
  }
  $("#meatForm").addEventListener("input", meatTotal);
  $("#meatForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target.elements;
    $("#meatMsg").textContent = "";
    if (!(+f.count.value > 0)) { $("#meatMsg").textContent = L("Write how many animals."); f.count.focus(); return; }
    if (!(+f.price.value > 0)) { $("#meatMsg").textContent = L("Write the price of one animal."); f.price.focus(); return; }
    try {
      meat = (await A().api("saveMeatBuy", { day: f.day.value, animal, count: f.count.value, price: f.price.value, kg: f.kg.value, supplier: f.supplier.value, note: f.note.value,
        month: f.day.value.slice(0, 7) })).meat;
      meatMonth = meat.month;
      ["count", "price", "kg", "note"].forEach(n => { f[n].value = ""; });
      meatTotal(); renderMeat(); A().toast(L("Added."));
    } catch (err) { $("#meatMsg").textContent = err.message; }
  });
  $("#meatPrev").addEventListener("click", () => { meatMonth = shiftMonth(meatMonth, -1); loadMeat(); });
  $("#meatNext").addEventListener("click", () => { meatMonth = shiftMonth(meatMonth, 1); loadMeat(); });

  /* ================= Bulk sales (butcher cashier, admin) ================= */
  let bulk = null, lines = [], method = "Cash", later = false, ahead = false, disp = null, dispTimer = null;
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const dayWord = (d, today) => (d === today ? L("Today") : d === addDays(today, 1) ? L("Tomorrow") : d && d < today ? `${d} · ${L("late")}` : d || "–");
  // the customer of the sale: a saved one, a new one (saved with the sale) or a one-time client (not saved)
  let custMode = "saved", custId = "", custQuery = "";
  const METHODS = ["Cash", "telebirr", "Card / bank"];
  const prod = id => (bulk ? bulk.products : []).find(p => p.id === id);
  const pname = p => (A().lang() === "am" ? p.am || p.en : p.en);
  const vatRate = () => (bulk ? bulk.vat / 100 : 0.15);
  const unitWord = p => L(p.unit === "kg" ? "kg" : "animals");
  async function loadBulk() {
    try { bulk = (await A().api("listBulk")).bulk; } catch (err) { $("#bulkList").innerHTML = `<p class="none error">${esc(err.message)}</p>`; return; }
    if (!lines.length) lines = [{ id: "sheep", qty: "", price: "" }];
    renderBulkForm(); renderBulkList(); renderOwed(); renderCustList(); renderBulkDeliver();
  }
  // "Paid now" or "Pays later" (an order by phone): the form changes with it
  function paintWhen() {
    $$("#bulkWhen [data-later]").forEach(b => { const on = (b.dataset.later === "1") === later; b.classList.toggle("active", on); b.setAttribute("aria-pressed", on); });
    $$("#bulkDeliver [data-ahead]").forEach(b => { const on = (b.dataset.ahead === "1") === ahead; b.classList.toggle("active", on); b.setAttribute("aria-pressed", on); });
    $("#bulkLater").hidden = !later;
    $("#bulkAhead").hidden = !ahead;
    $("#bulkMethod").hidden = later;
    $("#bulkSave").textContent = L(later ? "Save the order (pays later)" : ahead ? "Paid · save the order" : "Paid · save the sale");
  }
  $$("#bulkWhen [data-later]").forEach(b => b.addEventListener("click", () => { later = b.dataset.later === "1"; paintWhen(); }));
  $$("#bulkDeliver [data-ahead]").forEach(b => b.addEventListener("click", () => {
    ahead = b.dataset.ahead === "1";
    const f = $("#bulkForm").elements;
    if (ahead && !f.readyOn.value && bulk) f.readyOn.value = addDays(bulk.today, 1); // usually for the next day
    paintWhen();
  }));

  /* ---- Orders for a day: weigh and dispatch (butcher counter; the butcher cashier sees them too) ---- */
  function dispHtml(list, today) {
    return list.length ? list.map(o => {
      const early = o.readyOn && o.readyOn > today, late = o.readyOn && o.readyOn < today;
      return `<article class="card disp ${o.readyOn === today ? "is-today" : late ? "is-late" : ""}" data-id="${esc(o.id)}">
        <header><b class="disp-day">📅 ${esc(dayWord(o.readyOn, today))}</b>${o.readyOn && o.readyOn !== today && !late ? ` <span class="sub small">${esc(o.readyOn)}</span>` : ""}
          <span class="pill ${o.paid || o.status === "Paid" ? "po-received" : "po-sent"}">${L(o.paid || o.status === "Paid" ? "Paid" : "Not paid yet")}</span></header>
        <p><b translate="no">${esc(o.customer)}</b>${o.phone ? ` · <a href="tel:${esc(o.phone)}">📞 ${esc(o.phone)}</a>` : ""}</p>
        <ul class="kitems">${o.items.map(l => `<li><b>${l.unit === "kg" ? `${fmt(l.qty)} kg` : `${fmt(l.qty)} ×`}</b> <span translate="no">${esc(A().lang() === "am" ? l.am || l.en : l.en)}</span>${l.note ? ` <em>${esc(l.note)}</em>` : ""}</li>`).join("")}</ul>
        ${o.note ? `<p class="knotes">📝 <span translate="no">${esc(o.note)}</span></p>` : ""}
        ${o.status === "Unpaid" ? `<button type="button" class="link small" data-edit-bulk>✏️ ${L("Change the quantities")}</button>` : ""}
        <div class="disp-act"><label class="field"><span>${L("Total weight (kg)")}</span><input data-kg inputmode="decimal" autocomplete="off"></label>
          <button type="button" class="btn ${early ? "btn-ghost" : ""}" data-disp${early ? ' data-early="1"' : ""}>🚚 ${L(early ? "Dispatch early" : "Dispatch")}</button>
          <button type="button" class="link small" data-note>🖨 ${L("Delivery note")}</button></div>
      </article>`;
    }).join("") : `<p class="none">${L("No orders to deliver.")}</p>`;
  }
  function wireDisp(el, after, list) {
    el.querySelectorAll("[data-note]").forEach(b => b.addEventListener("click", () => {
      const card = b.closest("[data-id]"), o = (list || []).find(x => x.id === card.dataset.id);
      if (o) printDelivery(o, card.querySelector("[data-kg]").value.trim().replace(",", "."));
    }));
    el.querySelectorAll("[data-disp]").forEach(b => b.addEventListener("click", async () => {
      const card = b.closest("[data-id]"), kg = card.querySelector("[data-kg]").value.trim().replace(",", ".");
      if (!(+kg > 0)) { A().toast(L("Write the total weight in kg."), true); card.querySelector("[data-kg]").focus(); return; }
      const early = !!b.dataset.early;
      if (early && !confirm(L("This order is for a later day. Dispatch it now?"))) return;
      b.disabled = true;
      try { const d = await A().api("dispatchBulk", { id: card.dataset.id, weight: kg, early }); after(d); A().toast(`🚚 ${L("Dispatched")}: ${fmt(kg)} kg`); }
      catch (err) { A().toast(err.message, true); b.disabled = false; }
    }));
  }
  function renderBulkDeliver() {
    const list = bulk.toDeliver || [];
    $("#bulkDelCount").hidden = !list.length; $("#bulkDelCount").textContent = list.length;
    $("#bulkDelBadge").hidden = !list.length; $("#bulkDelBadge").textContent = list.length;
    $("#bulkDeliverList").innerHTML = dispHtml(list, bulk.today);
    wireDisp($("#bulkDeliverList"), d => { if (d.bulk) bulk = d.bulk; renderBulkDeliver(); renderOwed(); renderBulkList(); }, list);
    $$("#bulkDeliverList [data-edit-bulk]").forEach(b => b.addEventListener("click", () => openEdit(list.find(o => o.id === b.closest("[data-id]").dataset.id))));
  }
  // Change the quantities of an order not delivered and not paid yet
  let editing = null;
  function openEdit(o) {
    editing = o;
    $("#bulkEditTitle").textContent = `${L("Change the order")} · ${o.customer}`;
    $("#bulkEditRows").innerHTML = o.items.map((l, i) => `<label class="field inline edit-line" data-i="${i}"><span translate="no">${esc(A().lang() === "am" ? l.am || l.en : l.en)} <small class="sub">@ ${fmt(l.price)}</small></span>
      <input type="number" min="0" step="${l.unit === "kg" ? "0.1" : "1"}" inputmode="decimal" value="${esc(l.qty)}"> ${l.unit === "kg" ? "kg" : "×"}</label>`).join("");
    const paint = () => {
      const sub = $$("#bulkEditRows [data-i]").reduce((n, r) => n + (+r.querySelector("input").value || 0) * o.items[+r.dataset.i].price, 0);
      $("#bulkEditTotal").textContent = etb(round(sub * (1 + vatRate())));
    };
    $$("#bulkEditRows input").forEach(x => x.addEventListener("input", paint));
    paint();
    $("#bulkEditMsg").textContent = "";
    $("#bulkEditModal").showModal();
  }
  $("#bulkEditForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      bulk = (await A().api("editBulk", { id: editing.id, lines: $$("#bulkEditRows [data-i]").map(r => ({ i: +r.dataset.i, qty: r.querySelector("input").value })) })).bulk;
      $("#bulkEditModal").close();
      renderBulkDeliver(); renderOwed(); renderCustList();
      A().toast(L("Order changed."));
    } catch (err) { $("#bulkEditMsg").textContent = err.message; }
  });
  async function loadDispatch() {
    if (!["butcher", "admin"].includes(role())) return;
    try { disp = (await A().api("listDispatch")).dispatch; } catch (err) { return; }
    renderDispatch();
  }
  function renderDispatch() {
    $("#dispBox").hidden = false;
    const due = disp.orders.filter(o => !o.readyOn || o.readyOn <= disp.today).length;
    $("#dispCount").hidden = !due; $("#dispCount").textContent = due;
    $("#dispList").innerHTML = dispHtml(disp.orders, disp.today);
    $("#dispDone").innerHTML = disp.done.length ? `<details class="card kdone"><summary>${L("Dispatched today")} (${disp.done.length})</summary>
      <ul>${disp.done.map(o => `<li><b translate="no">${esc(o.customer)}</b> · ${fmt(o.weight)} kg · ${esc(String(o.dispatchedAt).slice(11, 16))} · <span translate="no">${esc(o.dispatchedBy)}</span></li>`).join("")}</ul></details>` : "";
    wireDisp($("#dispList"), d => { disp = d.dispatch; renderDispatch(); }, disp.orders);
    if (disp.company) window.SelamReceipt.remember(disp.company);
  }
  /* ---- Customers ---- */
  const custById = id => (bulk ? bulk.customers.find(c => c.id === id) : null);
  const custLine = c => [c.phone ? `📞 ${esc(c.phone)}` : "", esc(c.business || ""), esc(c.address || "")].filter(Boolean).join(" · ");
  function paintCustMode() {
    $$("#custMode [data-cm]").forEach(b => { const on = b.dataset.cm === custMode; b.classList.toggle("active", on); b.setAttribute("aria-pressed", on); });
    $("#custSaved").hidden = custMode !== "saved"; $("#custNew").hidden = custMode !== "new"; $("#custOnce").hidden = custMode !== "once";
    if (custMode === "saved") renderCustPick();
  }
  $$("#custMode [data-cm]").forEach(b => b.addEventListener("click", () => { custMode = b.dataset.cm; paintCustMode();
    const first = { saved: "#custSearch", new: "[name=nName]", once: "[name=customer]" }[custMode];
    const el = custMode === "saved" && custId ? null : $(custMode === "saved" ? first : "#bulkForm " + first);
    if (el) el.focus(); }));
  // Saved customer: search, tap one; the chosen one shows with their details
  function renderCustPick() {
    const el = $("#custPick"), chosen = custById(custId);
    $("#custSearch").hidden = !!chosen;
    if (chosen) {
      el.innerHTML = `<div class="cust-chosen"><div><b translate="no">${esc(chosen.name)}</b><div class="sub small" translate="no">${custLine(chosen)}${chosen.tin ? ` · TIN ${esc(chosen.tin)}` : ""}</div>
        ${chosen.owes > 0 ? `<div class="small warn-text">⚠ ${L("Still owes")} ${etb(chosen.owes)}</div>` : ""}${chosen.notes ? `<div class="small sub" translate="no">📝 ${esc(chosen.notes)}</div>` : ""}</div>
        <button type="button" class="link" data-change>${L("Change")}</button></div>`;
      el.querySelector("[data-change]").addEventListener("click", () => { custId = ""; renderCustPick(); $("#custSearch").focus(); });
      return;
    }
    const q = custQuery.trim().toLowerCase();
    const list = bulk.customers.filter(c => !q || [c.name, c.phone, c.business].join(" ").toLowerCase().includes(q)).slice(0, 8);
    el.innerHTML = !bulk.customers.length ? `<p class="none small">${L("No saved customers yet. Use ＋ New customer: they are saved with the sale.")}</p>`
      : list.length ? list.map(c => `<button type="button" class="cust-opt" data-c="${esc(c.id)}"><b translate="no">${esc(c.name)}</b><small translate="no">${custLine(c) || "&nbsp;"}</small>${c.owes > 0 ? `<small class="warn-text">${L("owes")} ${etb(c.owes)}</small>` : ""}</button>`).join("")
      : `<p class="none small">${L("Nobody found.")} <button type="button" class="link" data-new>＋ ${L("New customer")}</button></p>`;
    el.querySelectorAll("[data-c]").forEach(b => b.addEventListener("click", () => { custId = b.dataset.c; renderCustPick(); }));
    const nb = el.querySelector("[data-new]");
    if (nb) nb.addEventListener("click", () => { custMode = "new"; $("#bulkForm").elements.nName.value = custQuery; paintCustMode(); });
  }
  $("#custSearch").addEventListener("input", e => { custQuery = e.target.value; renderCustPick(); });
  // The customer list, with what each one owes and has bought
  function renderCustList() {
    $("#custCount").textContent = bulk.customers.length ? `· ${bulk.customers.length}` : "";
    $("#custList").innerHTML = bulk.customers.length ? `<div class="table-wrap"><table class="money-table"><thead><tr><th>${L("Customer")}</th><th>${L("Phone")}</th><th>${L("Business")}</th>
        <th class="num">${L("Owes")}</th><th class="num">${L("Bought")}</th><th>${L("Last order")}</th><th></th></tr></thead><tbody>
      ${bulk.customers.map(c => `<tr data-id="${esc(c.id)}"><td translate="no"><b>${esc(c.name)}</b>${c.address ? `<br><span class="sub small">${esc(c.address)}</span>` : ""}${c.tin ? `<br><span class="sub small">TIN ${esc(c.tin)}</span>` : ""}</td>
        <td>${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : ""}</td><td translate="no">${esc(c.business)}</td>
        <td class="num">${c.owes > 0 ? `<b class="warn-text">${fmt(c.owes)}</b>` : "–"}</td><td class="num">${fmt(c.bought)}</td><td>${esc(c.last)}</td>
        <td class="staff-acts"><button type="button" class="link" data-sell>${L("Sell")}</button> <button type="button" class="link" data-edit>${L("Edit")}</button></td></tr>`).join("")}
      </tbody></table></div>` : `<p class="none">${L("No saved customers yet.")}</p>`;
    $$("#custList [data-edit]").forEach(b => b.addEventListener("click", () => openCust(custById(b.closest("[data-id]").dataset.id))));
    $$("#custList [data-sell]").forEach(b => b.addEventListener("click", () => {
      custMode = "saved"; custId = b.closest("[data-id]").dataset.id; paintCustMode();
      $("#bulkForm").scrollIntoView({ behavior: "smooth", block: "start" });
    }));
  }
  let custEditing = null;
  function openCust(c) {
    custEditing = c || null;
    const f = $("#custForm");
    f.reset(); $("#custMsg").textContent = "";
    $("#custTitle").textContent = c ? `${L("Edit")}: ${c.name}` : L("Add a customer");
    if (c) ["name", "phone", "business", "address", "tin", "notes"].forEach(k => { f.elements[k].value = c[k] || ""; });
    $("#custDelBtn").hidden = !c;
    $("#custModal").showModal();
    f.elements.name.focus();
  }
  $("#custAddBtn").addEventListener("click", () => openCust(null));
  $("#custForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target.elements;
    if (!f.name.value.trim()) { $("#custMsg").textContent = L("Write the customer's name."); f.name.focus(); return; }
    try {
      const d = await A().api("saveMeatCustomer", { id: custEditing ? custEditing.id : "", name: f.name.value, phone: f.phone.value, business: f.business.value,
        address: f.address.value, tin: f.tin.value, notes: f.notes.value });
      bulk = d.bulk;
      $("#custModal").close();
      renderCustList(); renderCustPick(); renderOwed();
      A().toast(L("Saved."));
    } catch (err) { $("#custMsg").textContent = err.message; }
  });
  $("#custDelBtn").addEventListener("click", async () => {
    if (!custEditing || !confirm(`${custEditing.name}: ${L("remove from the customer list? Their past sales stay.")}`)) return;
    try {
      bulk = (await A().api("deleteMeatCustomer", { id: custEditing.id })).bulk;
      if (custId === custEditing.id) custId = "";
      $("#custModal").close();
      renderCustList(); renderCustPick();
    } catch (err) { $("#custMsg").textContent = err.message; }
  });
  // Orders still to be paid, oldest "pay by" first; overdue ones in red
  function renderOwed() {
    const el = $("#bulkOwed"), list = bulk.unpaid;
    $("#bulkBadge").hidden = !list.length; $("#bulkBadge").textContent = list.length;
    el.hidden = !list.length; $("#bulkNoDebt").hidden = !!list.length;
    if (!list.length) { el.innerHTML = ""; return; }
    const lineText = l => `${l.unit === "kg" ? `${fmt(l.qty)} kg` : `${fmt(l.qty)} ×`} ${A().lang() === "am" ? l.am || l.en : l.en}`;
    const late = s => s.payBy && s.payBy < bulk.today;
    el.innerHTML = `<div class="owed-head"><h3>📞 ${L("Waiting for payment")} <span class="n">${list.length}</span></h3><b>${L("Customers owe")}: ${etb(bulk.owedTotal)}</b></div>
      <div class="owed-who">${bulk.owes.map(o => `<span class="owed-chip"><b translate="no">${esc(o.customer)}</b> ${etb(o.total)}${o.orders > 1 ? ` <small>(${o.orders} ${L("orders")})</small>` : ""}</span>`).join("")}</div>
      ${list.map(s => `<article class="owed-order${late(s) ? " is-late" : ""}" data-id="${esc(s.id)}">
        <div class="oo-main"><div><b translate="no">${esc(s.customer)}</b>${s.phone ? ` · <a href="tel:${esc(s.phone)}">📞 ${esc(s.phone)}</a>` : ""}</div>
          <div class="sub small">${L("Ordered")} ${esc(s.time)} · <span translate="no">${esc(s.cashier)}</span>${s.readyOn ? ` · ${L("Ready on")} <b>${esc(s.readyOn)}</b>` : ""}${s.payBy ? ` · ${L("Pays by")} <b class="${late(s) ? "late" : ""}">${esc(s.payBy)}</b>${late(s) ? ` ⚠ ${L("late")}` : ""}` : ""}</div>
          <div class="small" translate="no">${s.items.map(l => esc(lineText(l))).join(" · ")}</div></div>
        <div class="oo-pay"><b class="oo-total">${etb(s.total)}</b>
          <select data-m aria-label="${esc(L("Payment"))}">${METHODS.map(m => `<option value="${m}">${esc(L(m))}</option>`).join("")}</select>
          <button type="button" class="btn btn-small" data-paid>${L("Paid")}</button>
          <button type="button" class="link small" data-print>${L("Print")}</button><button type="button" class="link small" data-statement>🧾 ${L("Statement")}</button><button type="button" class="link danger small" data-cancel>${L("Cancel")}</button></div>
      </article>`).join("")}`;
    el.querySelectorAll("[data-statement]").forEach(b => b.addEventListener("click", () => printStatement(list.find(x => x.id === b.closest("[data-id]").dataset.id))));
    el.querySelectorAll("[data-paid]").forEach(b => b.addEventListener("click", async () => {
      const row = b.closest("[data-id]"), s = list.find(x => x.id === row.dataset.id), m = row.querySelector("[data-m]").value;
      if (!confirm(`${s.customer}: ${etb(s.total)} (${L("VAT included")}), ${L(m)}. ${L("Has the money been received?")}`)) return;
      b.disabled = true;
      try { const d = await A().api("payBulk", { id: s.id, method: m }); bulk = d.bulk; renderOwed(); renderBulkList(); renderCustList(); A().toast(`${L("Paid")}: ${s.customer}, ${etb(s.total)}`); }
      catch (err) { A().toast(err.message, true); b.disabled = false; }
    }));
    el.querySelectorAll("[data-print]").forEach(b => b.addEventListener("click", () => printReceipt(list.find(x => x.id === b.closest("[data-id]").dataset.id))));
    el.querySelectorAll("[data-cancel]").forEach(b => b.addEventListener("click", async () => {
      const reason = prompt(L("Cancel this order? Write why (for example: the customer called it off):"), "");
      if (reason === null) return;
      try { bulk = (await A().api("cancelBulk", { id: b.closest("[data-id]").dataset.id, reason })).bulk; renderOwed(); renderBulkList(); } catch (err) { A().toast(err.message, true); }
    }));
  }
  // The products as big buttons: tap one to add a line
  function renderBulkForm() {
    $("#bulkProducts").innerHTML = bulk.products.map(p => `<button type="button" class="bulk-prod" data-p="${esc(p.id)}"><b translate="no">${esc(pname(p))}</b><small>${L(p.unit === "kg" ? "by the kg" : "per animal")}</small></button>`).join("");
    $$("#bulkProducts [data-p]").forEach(b => b.addEventListener("click", () => {
      const empty = lines.find(l => !l.qty && !l.price);
      if (empty) empty.id = b.dataset.p; else lines.push({ id: b.dataset.p, qty: "", price: "" });
      renderLines();
      const rows = $$("#bulkLines [data-i]"), i = empty ? lines.indexOf(empty) : lines.length - 1;
      rows[i].querySelector("[data-k=qty]").focus();
    }));
    $("#bulkMethod").innerHTML = METHODS.map(m => `<button type="button" data-m="${m}" class="${m === method ? "active" : ""}">${esc(L(m))}</button>`).join("");
    $$("#bulkMethod [data-m]").forEach(b => b.addEventListener("click", () => { method = b.dataset.m; $$("#bulkMethod [data-m]").forEach(x => x.classList.toggle("active", x === b)); }));
    if (custMode === "saved" && !bulk.customers.length && !custId) custMode = "new"; // nobody saved yet: start with a new customer
    paintCustMode();
    paintWhen();
    renderLines();
  }
  function renderLines() {
    $("#bulkLines").innerHTML = lines.map((l, i) => {
      const p = prod(l.id) || bulk.products[0];
      return `<div class="bulk-line" data-i="${i}">
        <label class="field"><span>${L("Product")}</span><select data-k="id">${bulk.products.map(x => `<option value="${esc(x.id)}"${x.id === l.id ? " selected" : ""}>${esc(pname(x))}</option>`).join("")}</select></label>
        <label class="field"><span>${L("How many")} (${esc(unitWord(p))})</span><input data-k="qty" type="number" min="0" step="${p.unit === "kg" ? "0.1" : "1"}" inputmode="decimal" value="${esc(l.qty)}"></label>
        <label class="field"><span>${L(p.unit === "kg" ? "Price per kg (ETB)" : "Price per animal (ETB)")}</span><input data-k="price" type="number" min="0" step="any" inputmode="decimal" value="${esc(l.price)}"></label>
        <span class="line-sum" data-sum>${(+l.qty > 0 && +l.price > 0) ? fmt(l.qty * l.price) : "–"}</span>
        <button type="button" class="icon" data-rm aria-label="${esc(L("Remove"))}">✕</button></div>`;
    }).join("") || `<p class="none">${L("Tap a product above.")}</p>`;
    $$("#bulkLines [data-i]").forEach(row => {
      const l = lines[+row.dataset.i];
      row.querySelector("[data-k=id]").addEventListener("change", e => { l.id = e.target.value; renderLines(); });
      ["qty", "price"].forEach(k => row.querySelector(`[data-k=${k}]`).addEventListener("input", e => {
        l[k] = e.target.value;
        row.querySelector("[data-sum]").textContent = (+l.qty > 0 && +l.price > 0) ? fmt(l.qty * l.price) : "–";
        bulkTotals();
      }));
      row.querySelector("[data-rm]").addEventListener("click", () => { lines.splice(+row.dataset.i, 1); renderLines(); });
    });
    bulkTotals();
  }
  function bulkTotals() {
    const sub = round(lines.reduce((n, l) => n + ((+l.qty || 0) * (+l.price || 0)), 0)), vat = round(sub * vatRate());
    $("#bulkSub").textContent = etb(sub);
    $("#bulkVatLbl").textContent = `${L("VAT")} ${bulk ? bulk.vat : 15}%`;
    $("#bulkVat").textContent = etb(vat);
    $("#bulkTotal").textContent = etb(round(sub + vat));
  }
  $("#bulkForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target.elements;
    $("#bulkMsg").textContent = "";
    const use = lines.filter(l => l.qty !== "" || l.price !== "");
    // who is buying
    let who = {}, whoName = "";
    if (custMode === "saved") {
      const c = custById(custId);
      if (!c) { $("#bulkMsg").textContent = L("Choose the customer, or use New customer / One-time client."); $("#custSearch").focus(); return; }
      who = { customerId: c.id }; whoName = c.name;
    } else if (custMode === "new") {
      if (!f.nName.value.trim()) { $("#bulkMsg").textContent = L("Write the customer's name."); f.nName.focus(); return; }
      who = { newCustomer: { name: f.nName.value, phone: f.nPhone.value, business: f.nBusiness.value, address: f.nAddress.value, tin: f.nTin.value } }; whoName = f.nName.value.trim();
    } else {
      if (later && !f.customer.value.trim()) { $("#bulkMsg").textContent = L("Pays later: write the customer's name and phone."); f.customer.focus(); return; }
      who = { customer: f.customer.value, phone: f.phone.value }; whoName = f.customer.value.trim() || L("One-time customer");
    }
    if (!use.length) { $("#bulkMsg").textContent = L("Tap a product above."); return; }
    const bad = use.find(l => !(+l.qty > 0) || !(+l.price > 0));
    if (bad) { $("#bulkMsg").textContent = L("Write how many and the price on every line."); return; }
    const total = round(use.reduce((n, l) => n + l.qty * l.price, 0) * (1 + vatRate()));
    if (!later && !confirm(`${whoName}: ${etb(total)} (${L("VAT included")}), ${L(method)}. ${L("Has the money been received?")}`)) return;
    const btn = e.target.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      const d = await A().api("saveBulk", { ...who, note: f.note.value, method, later,
        ahead, readyOn: ahead ? f.readyOn.value : "", payBy: later ? f.payBy.value : "", lines: use.map(l => ({ id: l.id, qty: l.qty, price: l.price })) });
      bulk = d.bulk;
      lines = [{ id: "sheep", qty: "", price: "" }];
      ["customer", "phone", "note", "readyOn", "payBy", "nName", "nPhone", "nBusiness", "nAddress", "nTin"].forEach(n => { f[n].value = ""; });
      custId = ""; custQuery = ""; $("#custSearch").value = ""; custMode = "saved"; paintCustMode();
      renderLines(); renderBulkList(); renderOwed(); renderCustList();
      A().toast(later ? `${L("Order saved; to be paid")}: ${d.sale.customer}, ${etb(d.sale.total)}` : `${L("Sold")}: ${d.sale.customer}, ${etb(d.sale.total)}`);
      later = false; ahead = false; paintWhen(); renderBulkDeliver();
      if (f.print.checked) printReceipt(d.sale);
    } catch (err) { $("#bulkMsg").textContent = err.message; }
    btn.disabled = false;
  });
  function renderBulkList() {
    const ok = bulk.rows.filter(s => s.status !== "Cancelled"), todayRows = ok.filter(s => s.day === today());
    $("#bulkToday").textContent = todayRows.length ? `· ${etb(todayRows.reduce((n, s) => n + s.total, 0))} (${todayRows.length})` : "";
    const lineText = l => `${l.unit === "kg" ? `${fmt(l.qty)} kg` : `${fmt(l.qty)} ×`} ${A().lang() === "am" ? l.am || l.en : l.en}`;
    const fresh = s => s.status !== "Cancelled" && (role() === "admin" || Date.now() - new Date(s.time.replace(" ", "T")).getTime() < bulk.cancelMinutes * 60000);
    $("#bulkList").innerHTML = bulk.rows.length ? `<div class="table-wrap"><table class="money-table"><thead><tr><th>${L("Time")}</th><th>${L("Customer")}</th><th>${L("What")}</th>
        <th class="num">${L("Total")}</th><th>${L("Payment")}</th><th></th></tr></thead><tbody>
      ${bulk.rows.map(s => `<tr data-id="${esc(s.id)}" class="${s.status === "Cancelled" ? "is-cancelled" : ""}"><td>${esc(s.time)}</td><td translate="no">${esc(s.customer)}${s.phone ? `<br><span class="sub small">${esc(s.phone)}</span>` : ""}</td>
        <td translate="no">${s.items.map(l => esc(lineText(l))).join("<br>")}</td><td class="num"><b>${fmt(s.total)}</b>${s.status === "Cancelled" ? `<br><span class="pill st-cancelled">${L("Cancelled")}</span>` : ""}</td>
        <td>${esc(L(s.payment))}${s.paidDay && s.paidDay !== s.day ? `<br><span class="sub small">${L("paid on")} ${esc(s.paidDay)}</span>` : ""}</td><td class="staff-acts"><button type="button" class="link" data-print>${L("Print")}</button>${fresh(s) ? ` <button type="button" class="link danger" data-cancel>${L("Cancel")}</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>` : `<p class="none">${L("No bulk sales in the last 7 days.")}</p>`;
    $$("#bulkList [data-print]").forEach(b => b.addEventListener("click", () => printReceipt(bulk.rows.find(s => s.id === b.closest("[data-id]").dataset.id))));
    $$("#bulkList [data-cancel]").forEach(b => b.addEventListener("click", async () => {
      const reason = prompt(L("Cancel this sale? Write why (for example: wrong price):"), "");
      if (reason === null) return;
      try { bulk = (await A().api("cancelBulk", { id: b.closest("[data-id]").dataset.id, reason })).bulk; renderBulkList(); } catch (err) { A().toast(err.message, true); }
    }));
  }
  // A statement for one customer: every order not paid yet, and the total owed
  function printStatement(s) {
    const mine = bulk.unpaid.filter(x => (s.customerId ? x.customerId === s.customerId : x.customer === s.customer));
    const cust = s.customerId ? bulk.customers.find(c => c.id === s.customerId) : null;
    const total = mine.reduce((n, x) => n + x.total, 0);
    window.SelamReceipt.print(bulk.company, { doc: L("Statement of account") + " · " + L("Meat supply"),
      meta: [[L("Customer"), s.customer], [L("Phone"), s.phone || (cust && cust.phone)], [L("Address"), cust && cust.address], [L("Customer TIN"), cust && cust.tin],
        [L("Date"), new Date().toLocaleString("en-GB")]],
      body: `<table>${mine.map(x => `<tr><td>${esc(x.day)}</td><td>${esc(x.id)}<br><small>${x.items.map(l => esc(`${l.unit === "kg" ? fmt(l.qty) + " kg" : fmt(l.qty) + " ×"} ${l.en}`)).join(", ")}</small>${x.payBy ? `<br><small>${esc(L("Pays by"))} ${esc(x.payBy)}</small>` : ""}</td><td>${fmt(x.total)}</td></tr>`).join("")}
        <tr class="t"><td></td><td>${esc(L("Total owed"))} (${esc(L("VAT included"))})</td><td>${fmt(Math.round(total * 100) / 100)} ETB</td></tr></table>
        <p>${esc(L("Please pay by the date on each order."))}</p>` });
  }
  // A delivery note for the order going out: what, how much it weighs, signatures (no prices)
  function printDelivery(o, kg) {
    const company = (bulk && bulk.company) || (window.SelamReceipt.company && window.SelamReceipt.company());
    window.SelamReceipt.print(company, { doc: L("Delivery note") + " · " + L("Meat supply"),
      meta: [[L("Order no."), o.id], [L("Customer"), o.customer], [L("Phone"), o.phone], [L("Delivery day"), o.readyOn], [L("Date"), new Date().toLocaleString("en-GB")]],
      body: `<table>${o.items.map(l => `<tr><td>${l.unit === "kg" ? `${fmt(l.qty)} kg` : `${fmt(l.qty)} ×`}</td><td>${esc(l.en)}${l.note ? ` (${esc(l.note)})` : ""}</td><td></td></tr>`).join("")}
        <tr class="t"><td></td><td>${esc(L("Total weight"))}</td><td>${kg ? `${fmt(kg)} kg` : "______ kg"}</td></tr></table>
        ${o.note ? `<p>${esc(o.note)}</p>` : ""}
        <p style="text-align:left;margin-top:22px">${esc(L("Given by"))}: ____________________</p>
        <p style="text-align:left;margin-top:16px">${esc(L("Received by (name and signature)"))}: ____________________</p>` });
  }
  // The receipt: the company's logo, name, address, TIN and VAT number at the top (admin-receipt.js)
  function printReceipt(s) {
    const cust = bulk && s.customerId ? bulk.customers.find(c => c.id === s.customerId) : null;
    window.SelamReceipt.print(bulk && bulk.company, { doc: L(s.status === "Unpaid" ? "Order — not paid yet" : "Receipt") + " · " + L("Meat supply"),
      meta: [[L("Receipt no."), s.id], [L("Date"), s.time], [L("Customer"), s.customer + (s.phone ? " · " + s.phone : "")], [L("Customer TIN"), cust && cust.tin],
        [L("Delivery day"), s.readyOn], [L("Pays by"), s.status === "Unpaid" ? s.payBy : ""], [L("Cashier"), s.cashier]],
      body: `<table>${s.items.map(l => `<tr><td>${l.unit === "kg" ? `${fmt(l.qty)} kg` : `${fmt(l.qty)} ×`}</td><td>${esc(l.en)} @ ${fmt(l.price)}</td><td>${fmt(l.sum)}</td></tr>`).join("")}
      <tr class="s"><td></td><td>${esc(L("Subtotal"))}</td><td>${fmt(s.subtotal)} ETB</td></tr>
      <tr><td></td><td>${esc(L("VAT"))} ${bulk ? bulk.vat : 15}%</td><td>${fmt(s.vat)} ETB</td></tr>
      <tr class="t"><td></td><td>${esc(L(s.status === "Unpaid" ? "Total to pay" : "Total"))}</td><td>${fmt(s.total)} ETB</td></tr></table>${s.payment ? `<p>${esc(L("Paid"))}: ${esc(L(s.payment))}</p>` : ""}` });
  }

  addEventListener("admin:view", e => {
    if (e.detail === "meatbuy" && ["owner", "admin"].includes(role())) loadMeat();
    if ((e.detail === "bulk" || e.detail === "bulkdebts") && ["meatcashier", "admin"].includes(role())) loadBulk();
    if (e.detail === "meatorders" && ["owner", "admin"].includes(role())) loadPlan();
    clearInterval(dispTimer);
    if (e.detail === "butcher" && ["butcher", "admin"].includes(role())) { loadDispatch(); dispTimer = setInterval(loadDispatch, 60000); }
  });
  addEventListener("admin:stop", () => { clearInterval(dispTimer); disp = null; ahead = false; meat = null; bulk = null; lines = []; method = "Cash"; later = false; custMode = "saved"; custId = ""; custQuery = ""; meatMonth = thisMonth(); });
  // the butcher cashier sees the number of orders waiting for payment on the tab, from the start
  addEventListener("admin:start", () => {
    if (!["meatcashier", "admin"].includes(role())) return;
    A().api("listBulk").then(d => { if (!bulk) { bulk = d.bulk; } $("#bulkBadge").hidden = !d.bulk.unpaid.length; $("#bulkBadge").textContent = d.bulk.unpaid.length; }).catch(() => {});
  });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => {
    if (meat && !$('.view[data-view="meatbuy"]').hidden) renderMeat();
    if (plan && !$('.view[data-view="meatorders"]').hidden) renderPlan();
    if (bulk && !$('.view[data-view="bulk"]').hidden) { renderBulkForm(); renderBulkList(); renderOwed(); renderCustList(); renderBulkDeliver(); }
    if (disp && !$('.view[data-view="butcher"]').hidden) renderDispatch();
  }, 0)));
})();
