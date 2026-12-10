/* Selam Village admin: orders to suppliers (inventory, admin).
   The store orders from a supplier; each order gets a number (PO-2026-0001) and is saved as a PDF to send:
   with the company's logo and name, the details of the person ordering (to contact), the date and the order number.
   One order or all the orders shown can go in one PDF (the browser's print window: "Save as PDF"). */
(function () {
  "use strict";
  const A = () => window.SelamAdmin;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => A().esc(s), L = s => A().L(s);
  const role = () => (A().session() || {}).role;
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
  const STATUS = { Sent: "Ordered", Received: "Received", Cancelled: "Cancelled" };
  let po = null, stock = [], lines = [], showAll = false;
  const mayOrder = () => ["inventory", "admin"].includes(role());

  async function load() {
    if (!mayOrder()) return;
    try {
      const [p, s] = await Promise.all([A().api("listPOs"), A().api("listStore")]);
      po = p.po; stock = (s.stock || []).filter(x => x.active);
      render();
    } catch (err) { $("#poList").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }

  const shown = () => po.orders.filter(o => showAll || o.status === "Sent");
  function render() {
    const open = po.orders.filter(o => o.status === "Sent").length;
    $("#poCount").textContent = open || ""; $("#poCount").hidden = !open;
    $$("#poShow [data-all]").forEach(b => b.classList.toggle("active", (b.dataset.all === "1") === showAll));
    const list = shown();
    $("#poPdfAll").disabled = !list.length;
    $("#poList").innerHTML = list.length ? `<div class="table-wrap"><table class="money-table"><thead><tr><th>${L("Order no.")}</th><th>${L("Date")}</th><th>${L("Supplier")}</th><th>${L("What")}</th><th>${L("Needed by")}</th><th>${L("Status")}</th><th></th></tr></thead><tbody>
      ${list.map(o => `<tr data-n="${esc(o.number)}" class="${o.status === "Cancelled" ? "is-cancelled" : ""}"><td><b>${esc(o.number)}</b></td><td>${esc(o.day)}</td>
        <td translate="no">${esc(o.supplier)}${o.phone ? `<br><a class="small" href="tel:${esc(o.phone)}">${esc(o.phone)}</a>` : ""}</td>
        <td translate="no" class="small">${o.lines.map(l => `${fmt(l.qty)} ${esc(l.unit || "×")} ${esc(l.name)}`).join("<br>")}</td>
        <td>${esc(o.neededBy || "–")}</td><td><span class="pill po-${o.status.toLowerCase()}">${L(STATUS[o.status] || o.status)}</span></td>
        <td class="staff-acts">${o.status === "Sent" ? `<button type="button" class="btn btn-small" data-recv>📥 ${L("Receive")}</button> ` : ""}<button type="button" class="btn btn-ghost btn-small" data-pdf>📄 PDF</button>${o.status === "Sent"
          ? ` <button type="button" class="link danger small" data-st="Cancelled">${L("Cancel")}</button>` : ""}</td></tr>
        ${o.status === "Received" && o.received.length ? `<tr class="po-got"><td></td><td colspan="6" class="small">${o.compliant === "Yes" ? `<span class="ok">✓ ${L("Everything as ordered")}</span>` : `<span class="warn-text">⚠ ${L("Not as ordered")}:</span> ${o.received.filter(l => !l.ok).map(l => `<span translate="no">${esc(l.name)}</span> ${fmt(l.qty)}/${fmt(l.ordered)}${l.note ? ` (${esc(l.note)})` : ""}`).join(" · ")}`}
          · ${L("Paid")} ETB ${fmt(o.received.reduce((n, l) => n + l.qty * l.price, 0))}${o.invoice ? ` · ${L("Invoice")} ${esc(o.invoice)}` : ""}</td></tr>` : ""}`).join("")}
      </tbody></table></div>` : `<p class="none">${L(showAll ? "No orders to suppliers yet." : "No open orders. Press “+ Order to a supplier”.")}</p>`;
    const byN = n => po.orders.find(o => o.number === n);
    $$("#poList [data-pdf]").forEach(b => b.addEventListener("click", () => pdf([byN(b.closest("[data-n]").dataset.n)])));
    $$("#poList [data-recv]").forEach(b => b.addEventListener("click", () => openRecv(byN(b.closest("[data-n]").dataset.n))));
    $$("#poList [data-st]").forEach(b => b.addEventListener("click", async () => {
      const o = byN(b.closest("[data-n]").dataset.n), st = b.dataset.st;
      if (!confirm(`${o.number} · ${o.supplier}: ${L("cancel this order?")}`)) return;
      try { po = (await A().api("setPOStatus", { number: o.number, status: st })).po; render(); } catch (err) { A().toast(err.message, true); }
    }));
  }

  /* ---- Receive: the order file opens; for each line "did it arrive as ordered?" and the price ---- */
  let recv = null;
  const num = v => +String(v).replace(",", ".") || 0;
  function openRecv(o) {
    recv = o;
    $("#recvTitle").textContent = `${L("Receive")} · ${o.number}`;
    $("#recvFile").innerHTML = `<div><b>${esc(o.number)}</b> · ${esc(o.day)}</div><div>${L("Supplier")}: <b translate="no">${esc(o.supplier)}</b>${o.phone ? ` · ${esc(o.phone)}` : ""}</div>
      <div class="sub small">${L("Ordered by")} <span translate="no">${esc(o.by)}</span>${o.neededBy ? ` · ${L("Needed by")} ${esc(o.neededBy)}` : ""}</div>
      <button type="button" class="link small" id="recvPdf">📄 ${L("See the order (PDF)")}</button>`;
    $("#recvPdf").addEventListener("click", () => pdf([o]));
    $("#recvRows").innerHTML = o.lines.map((l, i) => {
      const s = stock.find(x => x.id === l.id), unit = esc(l.unit || "");
      return `<div class="recv-line" data-i="${i}" data-ok="1">
        <div class="rl-head"><b translate="no">${esc(l.name)}</b><span>${L("Ordered")}: <b>${fmt(l.qty)}</b> ${unit}</span></div>
        <div class="rl-ask"><span>${L("Did it arrive as ordered?")}</span>
          <div class="seg"><button type="button" data-yes class="active">✓ ${L("Yes")}, ${fmt(l.qty)} ${unit}</button><button type="button" data-no>✗ ${L("No")}</button></div></div>
        <div class="rl-diff" hidden><label class="field"><span>${L("How many arrived?")}</span><input data-q inputmode="decimal" value="${esc(l.qty)}"></label>
          <label class="field"><span>${L("What was wrong?")}</span><input data-n maxlength="120" placeholder="${esc(L("Missing, broken, wrong item…"))}"></label></div>
        <div class="rl-price"><label class="field"><span>${L("Price of one (ETB)")}</span><input data-p inputmode="decimal" value="${s && s.buyPrice !== "" && s.buyPrice != null ? esc(s.buyPrice) : ""}"></label><b data-t>–</b></div>
      </div>`;
    }).join("");
    $$("#recvRows .recv-line").forEach(row => {
      const l = recv.lines[+row.dataset.i];
      const set = ok => {
        row.dataset.ok = ok ? "1" : "";
        row.querySelector("[data-yes]").classList.toggle("active", ok); row.querySelector("[data-no]").classList.toggle("active", !ok);
        row.querySelector(".rl-diff").hidden = ok; row.classList.toggle("is-diff", !ok);
        if (ok) row.querySelector("[data-q]").value = l.qty; else row.querySelector("[data-q]").select();
        paint();
      };
      row.querySelector("[data-yes]").addEventListener("click", () => set(true));
      row.querySelector("[data-no]").addEventListener("click", () => set(false));
      row.querySelectorAll("input").forEach(x => x.addEventListener("input", paint));
    });
    paint();
    $("#recvForm").elements.invoice.value = "";
    $("#recvMsg").textContent = "";
    $("#recvModal").showModal();
  }
  function paint() {
    let total = 0;
    $$("#recvRows .recv-line").forEach(row => {
      const q = num(row.querySelector("[data-q]").value), p = num(row.querySelector("[data-p]").value);
      row.querySelector("[data-t]").textContent = q * p > 0 ? `ETB ${fmt(Math.round(q * p * 100) / 100)}` : "–";
      total += q * p;
    });
    $("#recvTotal").textContent = "ETB " + fmt(Math.round(total * 100) / 100);
  }
  $("#recvForm").addEventListener("submit", async e => {
    e.preventDefault();
    const lines = $$("#recvRows .recv-line").map(row => ({ i: +row.dataset.i, ok: !!row.dataset.ok, qty: num(row.querySelector("[data-q]").value),
      price: num(row.querySelector("[data-p]").value), note: row.querySelector("[data-n]").value }));
    const noPrice = lines.find(l => l.qty > 0 && !(l.price > 0));
    if (noPrice) { $("#recvMsg").textContent = `${L("Write the price paid for:")} ${recv.lines[noPrice.i].name}`; $$("#recvRows [data-p]")[noPrice.i].focus(); return; }
    const same = lines.find(l => !l.ok && Math.abs(l.qty - recv.lines[l.i].qty) < 1e-9 && !l.note.trim());
    if (same) { $("#recvMsg").textContent = `${L("Write what was wrong with:")} ${recv.lines[same.i].name}`; $$("#recvRows [data-n]")[same.i].focus(); return; }
    const btn = e.target.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      const d = await A().api("receivePO", { number: recv.number, invoice: e.target.elements.invoice.value, lines });
      po = d.po;
      $("#recvModal").close();
      render();
      A().toast(`${L("Into the store")}: ${recv.number}${d.order.compliant === "Yes" ? "" : " · ⚠ " + L("Not as ordered")}`);
      if (window.SelamStore) window.SelamStore.reload();
      stock = (d.store.stock || []).filter(x => x.active);
    } catch (err) { $("#recvMsg").textContent = err.message; }
    btn.disabled = false;
  });

  /* ---- New order ---- */
  function openPO(fillLow) {
    const f = $("#poForm");
    f.reset(); $("#poMsg").textContent = "";
    lines = [{ id: "", qty: "" }];
    if (fillLow) fillLowLines();
    $("#poSuppliers").innerHTML = po.suppliers.map(s => `<option value="${esc(s.name)}">${esc(s.phone || "")}</option>`).join("");
    $("#poContact").innerHTML = `${L("On the PDF as the contact")}: <b>${esc(po.contact.name)}</b> · ${esc(po.contact.phone)}${po.contact.email ? ` · ${esc(po.contact.email)}` : ""}`;
    renderLines();
    $("#poModal").showModal();
    f.elements.supplier.focus();
  }
  const lowItems = () => stock.filter(s => s.storeLowAt !== "" && s.warehouse <= s.storeLowAt);
  function renderLines() {
    $("#poLow").hidden = !lowItems().length;
    $("#poLines").innerHTML = lines.map((l, i) => {
      const s = stock.find(x => x.id === l.id);
      return `<div class="po-line" data-i="${i}">
        <select data-k="id" aria-label="${esc(L("Item"))}"><option value="">${L("Choose the item")}</option>${stock.map(x => `<option value="${esc(x.id)}" ${x.id === l.id ? "selected" : ""}>${esc(x.name)}${x.unit ? ` (${esc(x.unit)})` : ""}</option>`).join("")}</select>
        <input data-k="qty" inputmode="decimal" placeholder="${esc(L("How many"))}" value="${esc(l.qty)}" aria-label="${esc(L("How many"))}">
        <span class="sub small">${s ? `${esc(s.unit || "")} · ${L("in the store")} ${fmt(s.warehouse)}` : ""}</span>
        <button type="button" class="icon" data-x aria-label="${esc(L("Remove"))}">✕</button></div>`;
    }).join("");
    $$("#poLines [data-k]").forEach(el => el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
      const l = lines[+el.closest("[data-i]").dataset.i];
      l[el.dataset.k] = el.value;
      if (el.tagName === "SELECT") renderLines();
    }));
    $$("#poLines [data-x]").forEach(b => b.addEventListener("click", () => { lines.splice(+b.closest("[data-i]").dataset.i, 1); if (!lines.length) lines.push({ id: "", qty: "" }); renderLines(); }));
  }
  $("#poAddLine").addEventListener("click", () => { lines.push({ id: "", qty: "" }); renderLines(); });
  // what is low in the store: ordered up to twice the "low at" level
  function fillLowLines() {
    lines = lines.filter(l => l.id);
    lowItems().forEach(s => { if (!lines.some(l => l.id === s.id)) lines.push({ id: s.id, qty: String(Math.max(1, Math.ceil(s.storeLowAt * 2 - Math.max(0, s.warehouse)))) }); });
    if (!lines.length) lines.push({ id: "", qty: "" });
  }
  $("#poLow").addEventListener("click", () => { fillLowLines(); renderLines(); });
  $("#poBtn").addEventListener("click", () => openPO(false));
  // "Order what is low" on the goods tab
  // "Order these" from the refill forecast (admin-refill.js): the order opens with those items and the suggested amounts
  addEventListener("store:orderlines", async e => {
    A().openView("suporders");
    if (!po) await load();
    openPO(false);
    lines = (e.detail || []).filter(l => stock.some(x => x.id === l.id)).map(l => ({ id: l.id, qty: String(l.qty) }));
    if (!lines.length) lines.push({ id: "", qty: "" });
    renderLines();
  });
  addEventListener("store:orderlow", async () => {
    A().openView("suporders");
    if (!po) await load();
    openPO(true);
  });
  $("#poForm").elements.supplier.addEventListener("change", e => {
    const s = po.suppliers.find(x => x.name.toLowerCase() === e.target.value.trim().toLowerCase()), ph = $("#poForm").elements.phone;
    if (s && s.phone && !ph.value) ph.value = s.phone;
  });
  $("#poForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target.elements, use = lines.filter(l => l.id);
    if (!f.supplier.value.trim()) { $("#poMsg").textContent = L("Write the supplier's name."); f.supplier.focus(); return; }
    if (!use.length) { $("#poMsg").textContent = L("Add at least one item to the order."); return; }
    const bad = use.find(l => !(+String(l.qty).replace(",", ".") > 0));
    if (bad) { $("#poMsg").textContent = `${L("Write how many for:")} ${stock.find(x => x.id === bad.id).name}`; return; }
    const btn = e.target.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      const d = await A().api("savePO", { supplier: f.supplier.value, phone: f.phone.value, neededBy: f.neededBy.value, deliverTo: f.deliverTo.value, note: f.note.value,
        lines: use.map(l => ({ id: l.id, qty: String(l.qty).replace(",", ".") })) });
      po = d.po;
      $("#poModal").close();
      render();
      A().toast(`${L("Order saved")}: ${d.order.number}`);
      if (f.pdf.checked) pdf([d.order]);
    } catch (err) { $("#poMsg").textContent = err.message; }
    btn.disabled = false;
  });
  $$("#poShow [data-all]").forEach(b => b.addEventListener("click", () => { showAll = b.dataset.all === "1"; render(); }));
  $("#poPdfAll").addEventListener("click", () => pdf(shown()));

  /* ---- The PDF: one page per order, through the browser's print window ("Save as PDF") ---- */
  function pdf(orders) {
    const w = window.open("", "_blank", "width=860,height=1000");
    if (!w) { A().toast(L("The browser blocked the print window. Allow pop-ups for this page."), true); return; }
    const c = po.company, logo = new URL("images/logo.png", location.href).href;
    const page = o => `<section class="po">
      <header><img src="${esc(logo)}" alt=""><div><h1>${esc(c.name)}</h1><p class="am">${esc(c.am)}</p><p>${esc(c.address)}</p><p>${esc(c.phone)}${c.email ? ` · ${esc(c.email)}` : ""}</p>${c.tin ? `<p><b>TIN:</b> ${esc(c.tin)}</p>` : ""}${c.vatReg ? `<p><b>VAT reg. no.:</b> ${esc(c.vatReg)}</p>` : ""}</div>
        <div class="ref"><h2>PURCHASE ORDER</h2><p class="am">የግዢ ትዕዛዝ</p><table><tr><th>Order no.</th><td><b>${esc(o.number)}</b></td></tr><tr><th>Date</th><td>${esc(o.day)}</td></tr>
        ${o.neededBy ? `<tr><th>Needed by</th><td><b>${esc(o.neededBy)}</b></td></tr>` : ""}</table></div></header>
      <div class="two"><div><h3>Supplier · አቅራቢ</h3><p><b>${esc(o.supplier)}</b></p>${o.phone ? `<p>${esc(o.phone)}</p>` : ""}</div>
        <div><h3>Contact for this order · ለዚህ ትዕዛዝ ተጠሪ</h3><p><b>${esc(o.by)}</b>${po.contact.title && o.byUser === (A().session() || {}).user ? ` · ${esc(po.contact.title)}` : " · Inventory / Store"}</p>
        <p>☎ ${esc(o.byPhone || c.phone)}</p>${o.byEmail ? `<p>✉ ${esc(o.byEmail)}</p>` : ""}</div></div>
      <table class="items"><thead><tr><th>#</th><th>Item · ዕቃ</th><th class="n">Quantity · ብዛት</th><th>Unit · መለኪያ</th></tr></thead>
        <tbody>${o.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}${l.note ? `<br><small>${esc(l.note)}</small>` : ""}</td><td class="n"><b>${fmt(l.qty)}</b></td><td>${esc(l.unit || "pcs")}</td></tr>`).join("")}</tbody></table>
      ${o.deliverTo ? `<p><b>Deliver to:</b> ${esc(o.deliverTo)}</p>` : `<p><b>Deliver to:</b> ${esc(c.name)}, ${esc(c.address)}</p>`}
      ${o.note ? `<p><b>Note:</b> ${esc(o.note)}</p>` : ""}
      <p class="small">Please quote the order number <b>${esc(o.number)}</b> on your delivery note and invoice. For any question call ${esc(o.by)} on ${esc(o.byPhone || c.phone)}.</p>
      <div class="sign"><div>Ordered by: ${esc(o.by)}<br><span>Signature</span></div><div>Received by the supplier<br><span>Signature and date</span></div></div>
      ${o.status !== "Sent" ? `<p class="stamp">${esc(o.status.toUpperCase())}</p>` : ""}
    </section>`;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(orders.length === 1 ? orders[0].number + " · " + orders[0].supplier : "Selam Village · purchase orders")}</title>
      <style>@page{size:A4;margin:16mm}body{font:13px/1.5 "Noto Sans Ethiopic","Segoe UI",Arial,sans-serif;color:#222;margin:0}
      .po{page-break-after:always;position:relative;padding:4px}.po:last-child{page-break-after:auto}
      header{display:grid;grid-template-columns:84px 1fr auto;gap:16px;align-items:start;border-bottom:3px solid #8b0000;padding-bottom:12px}
      header img{width:84px;height:84px;object-fit:contain}h1{margin:0;font-size:24px;color:#8b0000}h2{margin:0;font-size:18px;letter-spacing:.06em}p{margin:2px 0}.am{color:#555}
      .ref table{border-collapse:collapse;margin-top:6px}.ref th{text-align:left;padding:2px 10px 2px 0;color:#555;font-weight:normal}
      .two{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:18px 0}h3{margin:0 0 4px;font-size:12px;text-transform:uppercase;color:#8b0000;letter-spacing:.04em}
      .items{width:100%;border-collapse:collapse;margin:8px 0 16px}.items th,.items td{border:1px solid #bbb;padding:7px 9px;text-align:left;vertical-align:top}.items th{background:#f4ece6}.n{text-align:right!important}
      .small{font-size:11.5px;color:#444;margin-top:14px}.sign{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:46px}.sign div{border-top:1px solid #333;padding-top:6px}.sign span{color:#777;font-size:11px}
      .stamp{position:absolute;top:150px;right:40px;transform:rotate(-12deg);border:3px solid #8b0000;color:#8b0000;font-size:22px;font-weight:bold;padding:4px 14px;opacity:.6}
      .hint{background:#fff7d6;padding:8px 12px;font:13px Arial}@media print{.hint{display:none}}</style></head><body>
      <p class="hint">To save as a PDF: in the print window choose <b>Save as PDF</b> as the printer. · PDF ለማስቀመጥ በማተሚያው መስኮት <b>Save as PDF</b> ይምረጡ።</p>
      ${orders.map(page).join("")}
      <script>window.onload=()=>{setTimeout(()=>print(),300)}<\/script></body></html>`);
    w.document.close();
  }

  addEventListener("admin:view", e => { if (e.detail === "suporders") load(); });
  // the number of open orders on the menu, from the start
  addEventListener("admin:start", () => { if (mayOrder()) A().api("listPOs").then(d => { const n = d.po.orders.filter(o => o.status === "Sent").length; $("#poCount").hidden = !n; $("#poCount").textContent = n; }).catch(() => {}); });
  addEventListener("admin:stop", () => { po = null; stock = []; lines = []; showAll = false; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (po && !$('.view[data-view="suporders"]').hidden) render(); }, 0)));
})();
