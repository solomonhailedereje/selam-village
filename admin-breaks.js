/* Admin page: breakages. The barista, the kitchen, the waiters and the butcher report what was broken,
   spilled or spoiled. A stock item comes off the shelf at once; something that is not in the stock
   (a glass, a plate) is only written down. The owner and the general manager (without the value) see every
   report, with who and what; the owner hears a sound when a new one comes. Loaded before admin.js. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  // the role on screen: the admin looking at another role's screen sees exactly what that role sees
  const role = () => (A().asRole ? A().asRole() : (A().session() || {}).role);
  const viewing = () => !!(A().viewing && A().viewing());
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const REPORTERS = ["waiter", "barista", "kitchen", "butcher", "admin"];
  const SEES_ALL = ["manager", "admin"]; // the owner sees breakages in Reports → Stock
  const STORE_NAMES = { bar: "Drinks (bar)", kitchen: "Dishes (kitchen)", butcher: "Butcher" };
  const ROLE_LABEL = r => (A().roleName ? A().roleName(r) : r);
  let data = null, days = 7, view = "", timer = null, seen = null;
  const reports = () => REPORTERS.includes(role());
  const seesAll = () => SEES_ALL.includes(role());
  const uses = () => reports() || seesAll();
  const form = $("#breakForm");

  async function load() {
    try { data = await A().api("listBreaks", { days }); } catch (err) {
      if (view === "breaks") $("#breakList").innerHTML = `<p class="none error">${esc(err.message)}</p>`;
      return;
    }
    news();
    if (view === "breaks") render();
  }
  // The owner (and the admin) hear about every new report, on any screen
  function news() {
    const fresh = data.breaks.filter(b => seen && !seen.has(b.id));
    if (fresh.length && ["owner", "admin"].includes(role())) {
      A().beep();
      const b = fresh[0];
      A().toast(`💥 ${L("Breakage")}: ${qtyText(b)} ${b.item} · ${L(b.reason)} (${b.by})${fresh.length > 1 ? ` +${fresh.length - 1}` : ""}`, true);
    }
    seen = new Set([...(seen || []), ...data.breaks.map(b => b.id)]);
    const today = new Date().toISOString().slice(0, 10);
    const n = seesAll() ? data.breaks.filter(b => b.time.slice(0, 10) === today).length : 0;
    $("#breakBadge").hidden = !n; $("#breakBadge").textContent = n;
  }
  const qtyText = b => `${fmt(b.qty)}${b.unit ? " " + b.unit : " ×"}`;

  function fillForm() {
    const sel = form.elements.what, keep = sel.value;
    const groups = {};
    const nm = it => (A().lang() === "am" && it.am ? it.am : it.name);
    const st = { barista: "bar", kitchen: "kitchen", butcher: "butcher" }[role()];
    data.items.filter(it => !viewing() || !st || it.store === st).forEach(it => (groups[it.store] = groups[it.store] || []).push(it));
    sel.innerHTML = `<option value="">${esc(L("Choose…"))}</option>` + Object.keys(groups).map(st => `<optgroup label="${esc(L(STORE_NAMES[st] || st))}">` +
      groups[st].sort((a, b) => nm(a).localeCompare(nm(b))).map(it => `<option value="${esc(it.id)}" translate="no">${esc(nm(it))}${it.unit ? ` (${esc(it.unit)})` : ""}</option>`).join("") + `</optgroup>`).join("") +
      `<option value="other">${esc(L("Something else (glass, plate, cup…)"))}</option>`;
    if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
    form.elements.reason.innerHTML = data.reasons.map(r => `<option value="${esc(r)}">${esc(L(r))}</option>`).join("");
    itemChanged();
  }
  function itemChanged() {
    const v = form.elements.what.value, it = data && data.items.find(x => x.id === v);
    $("#breakOther").hidden = v !== "other";
    form.elements.other.required = v === "other";
    $("#breakUnit").textContent = it && it.unit ? it.unit : "";
    $("#breakStockNote").textContent = L(v === "other" ? "Not in the stock: it is only written down." : it ? (it.stock === false ? "No stock items are linked to it: it is only written down." : "What it is made of is taken off the stock now.") : "");
  }
  form.elements.what.addEventListener("change", itemChanged);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const f = form.elements, msg = $("#breakMsg");
    msg.textContent = "";
    if (!f.what.value) { msg.textContent = L("Choose what was broken."); return; }
    if (f.what.value === "other" && !f.other.value.trim()) { msg.textContent = L("Write what was broken."); f.other.focus(); return; }
    if (!(+f.qty.value > 0)) { msg.textContent = L("Write how many."); f.qty.focus(); return; }
    const btn = $("#breakSend");
    btn.disabled = true;
    try {
      data = await A().api("reportBreak", { id: f.what.value === "other" ? "" : f.what.value, other: f.other.value, qty: +f.qty.value, reason: f.reason.value, note: f.note.value, days });
      seen = new Set([...(seen || []), ...data.breaks.map(b => b.id)]);
      A().toast(L("Reported. The manager and the owner can see it."));
      form.reset(); f.qty.value = 1;
      render();
    } catch (err) { msg.textContent = err.message; }
    btn.disabled = false;
  });

  function render() {
    if (!data) return;
    form.hidden = !reports();
    if (reports()) fillForm();
    $("#breakIntro").textContent = L(seesAll()
      ? "What the bar, the kitchen, the waiters and the butcher reported as broken, spilled or spoiled. Stock items were taken off the stock when they were reported."
      : "Broke, spilled or spoiled something? Report it here: it is taken off the stock and the manager and the owner see it.");
    // viewing as a role: only what people of that role reported, without the value (as they see it)
    const list = viewing() && !seesAll() ? data.breaks.filter(b => b.role === role()).map(b => Object.assign({}, b, { value: undefined })) : data.breaks;
    const money = list.some(b => b.value !== undefined && b.value !== null) || (role() !== "manager" && seesAll());
    const tiles = [["Reports", list.length]];
    if (money) tiles.push(["Value (ETB)", fmt(list.reduce((n, b) => n + (b.value || 0), 0))]);
    if (seesAll()) {
      const by = {}, what = {};
      list.forEach(b => { by[b.by] = (by[b.by] || 0) + 1; const k = b.item + (b.unit ? " (" + b.unit + ")" : ""); what[k] = (what[k] || 0) + b.qty; });
      const top = o => Object.keys(o).sort((a, b) => o[b] - o[a]).slice(0, 4);
      if (list.length) {
        tiles.push(["Who reported", top(by).map(k => `<span translate="no">${esc(k)}</span>: ${by[k]}`).join("<br>"), true]);
        tiles.push(["Most often", top(what).map(k => `<span translate="no">${esc(k)}</span>: ${fmt(what[k])}`).join("<br>"), true]);
      }
    }
    $("#breakTiles").innerHTML = tiles.map(([k, v, html]) => `<div class="tile"><span>${L(k)}</span><b${html ? ' class="small"' : ""}>${html ? v : esc(v)}</b></div>`).join("");
    $("#breakList").innerHTML = list.length ? `<table class="break-table"><thead><tr><th>${L("Time")}</th>${seesAll() ? `<th>${L("Who")}</th>` : ""}<th>${L("What")}</th>
      <th class="num">${L("Quantity")}</th><th>${L("Reason")}</th><th>${L("Note")}</th>${money ? `<th class="num">${L("Value (ETB)")}</th>` : ""}</tr></thead><tbody>` +
      list.map(b => `<tr><td>${esc(b.time)}</td>${seesAll() ? `<td translate="no">${esc(b.by)}<br><span class="sub small">${esc(L(ROLE_LABEL(b.role)))}</span></td>` : ""}
        <td translate="no">${esc(b.item)}${b.store ? `<br><span class="sub small">${esc(L(STORE_NAMES[b.store] || b.store))}${b.stock ? "" : " · " + esc(L("not in the stock"))}</span>` : ""}</td>
        <td class="num">${esc(qtyText(b))}</td><td><span class="pill br-${esc(b.reason.toLowerCase())}">${esc(L(b.reason))}</span></td><td data-tr>${esc(b.note)}</td>
        ${money ? `<td class="num">${b.value == null ? "–" : fmt(b.value)}</td>` : ""}</tr>`).join("") + `</tbody></table>`
      : `<p class="none">${L("Nothing reported in this period.")}</p>`;
  }

  $$("#breakRange button").forEach(b => b.addEventListener("click", () => {
    days = +b.dataset.days;
    $$("#breakRange button").forEach(x => x.classList.toggle("active", x === b));
    load();
  }));
  // the admin switching to another role's screen: the badge counts as that role would see it
  addEventListener("admin:view", () => { if (data) news(); });
  // "💥 Breakage" buttons on the work screens open this view

  addEventListener("admin:start", () => {
    data = null; seen = null; view = "";
    clearInterval(timer);
    if (!uses()) return;
    load();
    timer = setInterval(() => { if (!document.hidden && (["owner", "admin"].includes(role()) || view === "breaks")) load(); }, 60000);
  });
  addEventListener("admin:view", e => {
    view = e.detail;
    if (view === "breaks") { render(); load(); if (reports()) setTimeout(() => form.elements.what.focus(), 50); }
  });
  addEventListener("admin:stop", () => { clearInterval(timer); data = null; seen = null; view = ""; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (view === "breaks") render(); }, 0)));
})();
