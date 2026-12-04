/* Admin page: offers (on the house). The owner hears a sound and sees a message when a waiter marks a dish
   as offered. Offers wait as "Not approved yet" until the owner approves or refuses them, whenever they get to it. The general manager sees them without
   the value. Loaded before admin.js. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  const role = () => (A().session() || {}).role;
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const WAIT = "Not approved yet";
  let offers = null, days = 7, view = "", timer = null, seen = null;
  const canCheck = () => ["owner", "admin"].includes(role());
  const uses = () => ["owner", "manager", "admin"].includes(role());

  async function load() {
    try { offers = (await A().api("listOffers", { days })).offers || []; } catch (err) {
      if (view === "offers") $("#offerList").innerHTML = `<p class="none error">${esc(err.message)}</p>`;
      return;
    }
    // A new offer: sound and message for the owner (and admin)
    const fresh = offers.filter(o => o.status === WAIT && seen && !seen.has(o.id));
    if (fresh.length && canCheck()) {
      A().beep();
      const o = fresh[0];
      A().toast(`🎁 ${L("New offer")}: ${o.item} → ${o.to} (${L("offered by")} ${o.by}, ${L("waiter")} ${o.waiter})${fresh.length > 1 ? ` +${fresh.length - 1}` : ""}`);
    }
    seen = new Set([...(seen || []), ...offers.map(o => o.id)]);
    const n = offers.filter(o => o.status === WAIT).length;
    $("#offerBadge").hidden = !n || !canCheck(); $("#offerBadge").textContent = n;
    if (view === "offers") render();
  }

  function render() {
    if (!offers) return;
    const live = offers.filter(o => o.status !== "Cancelled");
    const money = live.some(o => o.value !== undefined);
    const byWho = {};
    live.forEach(o => { byWho[o.by] = (byWho[o.by] || 0) + (o.value || 0); });
    $("#offerTiles").innerHTML = [["Offers to clients", live.length], ["Not approved yet", live.filter(o => o.status === WAIT).length], ["Approved", live.filter(o => o.status === "Approved").length],
      ["Refused", live.filter(o => o.status === "Refused").length]]
      .concat(money ? [["Value (ETB)", fmt(live.reduce((n, o) => n + o.value, 0))]] : [])
      .map(([k, v]) => `<div class="tile"><span>${L(k)}</span><b>${esc(v)}</b></div>`).join("") +
      (money && Object.keys(byWho).length ? `<div class="tile"><span>${L("By who offered (ETB)")}</span><b class="small">${Object.keys(byWho).map(k => `<span translate="no">${esc(k)}</span> ${fmt(byWho[k])}`).join(" · ")}</b></div>` : "");
    offers.sort((a, b) => (b.status === WAIT) - (a.status === WAIT) || b.time.localeCompare(a.time));
    $("#offerList").innerHTML = offers.length ? `<table class="offer-table"><thead><tr><th>${L("Time")}</th><th>${L("Table")}</th><th>${L("Item")}</th>
      ${money ? `<th class="num">${L("Value (ETB)")}</th>` : ""}<th>${L("Offered by")}</th><th>${L("Offered to")}</th><th>${L("Waiter")}</th><th>${L("Status")}</th><th></th></tr></thead><tbody>` +
      offers.map(o => `<tr data-id="${esc(o.id)}" class="${o.status === "Cancelled" ? "cancelled" : ""}">
        <td>${esc(o.time)}</td><td translate="no">${esc(window.SelamFloor ? window.SelamFloor.tableName(o.table) : o.table)}</td><td translate="no">${esc(o.item)}</td>${money ? `<td class="num">${fmt(o.value)}</td>` : ""}
        <td translate="no">${esc(o.by)}</td><td translate="no">${esc(o.to)}</td><td translate="no">${esc(o.waiter)}</td>
        <td class="st-${esc(o.status.toLowerCase().replace(/ /g, "-"))}">${esc(L(o.status))}${o.note ? `<br><span class="sub" translate="no">${esc(o.note)}</span>` : ""}</td>
        <td>${canCheck() && o.status !== "Cancelled" ? `<div class="offer-acts">${o.status !== "Approved" ? `<button type="button" class="btn btn-small" data-ok>${L("Approve")}</button>` : ""}
          ${o.status !== "Refused" ? `<button type="button" class="btn btn-ghost btn-small" data-no>${L("Refuse")}</button>` : ""}</div>` : ""}</td>
      </tr>`).join("") + `</tbody></table>` : `<p class="none">${L("No offers in this period.")}</p>`;
    $$("#offerList [data-ok]").forEach(b => b.addEventListener("click", () => check(b, true, "")));
    $$("#offerList [data-no]").forEach(b => b.addEventListener("click", () => {
      const note = prompt(L("Refuse: write a short note (for example: I did not offer this)."), "");
      if (note !== null) check(b, false, note);
    }));
  }
  async function check(btn, ok, note) {
    btn.disabled = true;
    try {
      offers = (await A().api("checkOffer", { id: btn.closest("[data-id]").dataset.id, ok, note, days })).offers;
      const n = offers.filter(o => o.status === WAIT).length;
      $("#offerBadge").hidden = !n; $("#offerBadge").textContent = n;
      render();
    } catch (err) { A().toast(err.message, true); btn.disabled = false; }
  }
  $$("#offerRange button").forEach(b => b.addEventListener("click", () => {
    days = +b.dataset.days;
    $$("#offerRange button").forEach(x => x.classList.toggle("active", x === b));
    load();
  }));

  addEventListener("admin:start", () => {
    offers = null; seen = null; view = "";
    clearInterval(timer);
    if (!uses()) return;
    load();
    // The owner hears about new offers on any screen
    timer = setInterval(() => { if (!document.hidden && (canCheck() || view === "offers")) load(); }, 30000);
  });
  addEventListener("admin:view", e => { view = e.detail; if (view === "offers") { render(); load(); } });
  addEventListener("admin:stop", () => { clearInterval(timer); offers = null; seen = null; view = ""; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (view === "offers") render(); }, 0)));
})();
