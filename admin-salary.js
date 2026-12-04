/* Selam Village admin: salaries (owner). The list of the people to pay this month with their salary (written by the
   general manager when they register the person); the owner ticks each one when paid. */
(function () {
  "use strict";
  const A = () => window.SelamAdmin;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => A().esc(s), L = s => A().L(s);
  const role = () => (A().session() || {}).role;
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const thisMonth = () => new Date().toISOString().slice(0, 7);
  const ROLE = { manager: "General manager", waiter: "Waiter", barista: "Barista", cashier: "Cashier", meatcashier: "Butcher cashier", kitchen: "Kitchen",
    butcher: "Butcher", inventory: "Inventory", reception: "Reception", rooms: "Housekeeping", owner: "Owner" };
  let sal = null, month = thisMonth();
  const monthName = m => (A().lang() === "am" && window.EthCal ? EthCal.month(m) : new Date(m + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }));

  async function load() {
    try { sal = (await A().api("listSalaries", { month })).salaries; render(); }
    catch (err) { $("#salList").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }
  function render() {
    $("#salMonth").textContent = monthName(month);
    $("#salNext").disabled = month >= thisMonth();
    const left = sal.rows.filter(r => !r.paid).length;
    if (month === thisMonth()) { $("#salBadge").hidden = !left; $("#salBadge").textContent = left; }
    $("#salTiles").innerHTML = `<div class="rep-tile"><span class="lbl">${L("Salaries this month")}</span><b>ETB ${fmt(sal.total)}</b><small>${sal.rows.length} ${L("people")}</small></div>
      <div class="rep-tile"><span class="lbl">${L("Paid")}</span><b class="ok">ETB ${fmt(sal.paidTotal)}</b><small>${sal.rows.length - left} ${L("people")}</small></div>
      <div class="rep-tile"><span class="lbl">${L("Still to pay")}</span><b class="${left ? "warn-text" : ""}">ETB ${fmt(sal.left)}</b><small>${left} ${L("people")}</small></div>`;
    $("#salList").innerHTML = sal.rows.length ? `<ul class="sal-list">${sal.rows.map(r => `<li class="${r.paid ? "is-paid" : ""}" data-u="${esc(r.user)}">
        <label class="sal-tick"><input type="checkbox" ${r.paid ? "checked" : ""} aria-label="${esc(L("Paid"))}: ${esc(r.name)}"><span aria-hidden="true">✓</span></label>
        <div class="sal-who"><b translate="no">${esc(r.name)}</b><span class="sub small">${esc(r.title || L(ROLE[r.role] || r.role))}${r.days < r.monthDays ? ` · ${r.days}/${r.monthDays} ${L("days")}` : ""}</span></div>
        <div class="sal-amt"><b>ETB ${fmt(r.pay)}</b>${r.pay !== r.salary ? `<span class="sub small">${L("of")} ${fmt(r.salary)}</span>` : ""}</div>
        <div class="sal-when small">${r.paid ? `<span class="ok">${L("Paid")} ${esc(r.paidAt)}</span>` : `<span class="sub">${L("Not paid yet")}</span>`}</div></li>`).join("")}</ul>
      ${sal.noSalary.length ? `<p class="small warn-text">⚠ ${L("No salary written yet (the general manager adds it in Staff):")} <span translate="no">${sal.noSalary.map(esc).join(", ")}</span></p>` : ""}`
      : `<p class="none">${L("Nobody to pay this month.")}</p>`;
    $$("#salList input[type=checkbox]").forEach(cb => cb.addEventListener("change", async () => {
      const li = cb.closest("[data-u]");
      cb.disabled = true;
      try { sal = (await A().api("markSalary", { month, user: li.dataset.u, paid: cb.checked })).salaries; render(); }
      catch (err) { A().toast(err.message, true); cb.checked = !cb.checked; cb.disabled = false; }
    }));
  }
  const shift = n => { const d = new Date(month + "-15T12:00:00"); d.setMonth(d.getMonth() + n); month = d.toISOString().slice(0, 7); load(); };
  $("#salPrev").addEventListener("click", () => shift(-1));
  $("#salNext").addEventListener("click", () => shift(1));
  addEventListener("admin:view", e => { if (e.detail === "salaries" && ["owner", "admin"].includes(role())) load(); });
  addEventListener("admin:start", () => { if (["owner", "admin"].includes(role())) A().api("listSalaries", { month: thisMonth() }).then(d => { const n = d.salaries.rows.filter(r => !r.paid).length; $("#salBadge").hidden = !n; $("#salBadge").textContent = n; }).catch(() => {}); });
  addEventListener("admin:stop", () => { sal = null; month = thisMonth(); });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (sal && !$('.view[data-view="salaries"]').hidden) render(); }, 0)));
})();
