/* Admin page: Reports (owner, general manager, admin). How things are going, one page per area, with only a few
   numbers each: Today, Money (not for the manager), Restaurant & bar, Rooms, Stock, Team, Guests. Each page: up to
   four numbers (compared with the period before), what needs attention, one chart and one short list.
   Loaded before admin.js. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  const role = () => (A().session() || {}).role;
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });
  const PAGES = [
    ["today", "Today", "☀️"], ["money", "Money", "💰"], ["profit", "Profit & pay", "💹"], ["restaurant", "Restaurant & bar", "🍽"], ["rooms", "Rooms", "🛏"],
    ["stock", "Stock", "📦"], ["team", "Team", "👥"], ["guests", "Guests", "⭐"],
  ];
  const DEPTS = { waiters: "Waiters", kitchen: "Kitchen", bar: "Bar", butcher: "Butcher counter", cashiers: "Cashiers", stock: "Stock",
    rooms: "Rooms", sales: "Sales", team: "Team" };
  const ROLE_WORDS = { waiter: "Waiter", barista: "Barista", kitchen: "Kitchen coordinator", butcher: "Butcher", cashier: "Cashier",
    meatcashier: "Butcher cashier", reception: "Reception", rooms: "Rooms coordinator", inventory: "Inventory" };
  let data = null, days = 7, page = "today", view = "", timer = null, loading = false;
  // Profit & pay is by calendar month
  let profit = null, month = new Date().toISOString().slice(0, 7);
  const shiftMonth = (m, n) => { const d = new Date(m + "-15T12:00:00"); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
  const monthName = m => { if (A().lang() === "am" && window.EthCal) return EthCal.month(m); try { return new Date(m + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }); } catch (_) { return m; } };
  const etb = n => `ETB ${fmt(n)}`;
  async function loadProfit() {
    $("#repPage").innerHTML = `<p class="none">${L("Loading…")}</p>`;
    try { profit = (await A().api("profit", { month })).profit; } catch (err) { $("#repPage").innerHTML = `<p class="none error">${esc(err.message)}</p>`; return; }
    if (page === "profit") renderProfit();
  }
  function renderProfit() {
    const p = profit;
    const roleWord = r => (r.title || L(ROLE_WORDS[r.role] || (r.role === "manager" ? "General manager" : r.role)));
    const tile = (label, v, cls, sub) => `<div class="rep-tile ${cls || ""}"><span class="lbl">${esc(L(label))}</span><b class="rep-num"><small class="u">ETB</small> ${fmt(v)}</b>${sub ? `<span class="sub small">${sub}</span>` : ""}</div>`;
    const spent = [["Salaries", p.expenses.salaries], ["Goods bought (deliveries)", p.expenses.purchases], ["Meat bought (animals)", p.expenses.meat || 0]].concat(p.other.map(o => [o.category, o.amount])).filter(x => x[1] > 0);
    const list = (title, rows) => listHtml({ title, rows: rows.map(([label, v]) => ({ label: L(label), v, unit: "ETB" })) });
    $("#repPage").innerHTML = `<div class="month-nav rep-month"><button type="button" class="btn btn-ghost btn-small" data-m="-1" aria-label="${esc(L("Previous month"))}">‹</button><b>${esc(monthName(p.month))}</b>
        <button type="button" class="btn btn-ghost btn-small" data-m="1" aria-label="${esc(L("Next month"))}"${p.current ? " disabled" : ""}>›</button></div>
      <div class="rep-tiles">
        ${tile("Income", p.income.total)}
        ${tile("Expenses", p.expenses.total)}
        ${tile(p.profit >= 0 ? "Profit" : "Loss", Math.abs(p.profit), p.profit >= 0 ? "is-profit" : "is-loss", p.income.total > 0 ? `${Math.round((p.profit / p.income.total) * 100)}% ${L("of the income")}` : "")}
        ${tile(p.current ? "Salaries to pay this month" : "Salaries for the month", p.expenses.salaries, "", `${p.payroll.length} ${L(p.payroll.length === 1 ? "person" : "people")}`)}
      </div>
      ${window.SelamCharts ? `<div class="card"><div class="fin-grid">
        ${window.SelamCharts.donut({ title: L("Where the money came from"), unit: "ETB", center: L("income"), otherName: L("Other"), empty: L("Nothing recorded this month."), parts: [["Restaurant & bar", p.income.restaurant], ["Rooms", p.income.rooms], ["Online food orders", p.income.food], ["Bulk meat sales", p.income.bulk || 0]].map(([k, v]) => [L(k), v]) })}
        ${window.SelamCharts.donut({ title: L("Where the money went"), unit: "ETB", center: L("expenses"), otherName: L("Other"), empty: L("Nothing recorded this month."), parts: spent.map(([k, v]) => [L(k), v]) })}</div>
        <div class="fin-grid">${window.SelamCharts.columns({ title: L("Income and expenses, last 6 months"), unit: "ETB", labels: p.history.map(h => monthName(h.month).split(" ")[0].slice(0, 3)),
          series: [{ name: L("Income"), values: p.history.map(h => h.income), color: window.SelamCharts.colors.income }, { name: L("Expenses"), values: p.history.map(h => h.expenses), color: window.SelamCharts.colors.costs }] })}
        ${window.SelamCharts.posneg({ title: L("Profit per month"), unit: "ETB", labels: p.history.map(h => monthName(h.month).split(" ")[0].slice(0, 3)), values: p.history.map(h => h.profit), posName: L("Profit"), negName: L("Loss") })}</div></div>` : ""}
      <div class="rep-cols">
        ${list("Where the money came from", [["Restaurant & bar", p.income.restaurant], ["Rooms", p.income.rooms], ["Online food orders", p.income.food], ["Bulk meat sales", p.income.bulk || 0]])}
        ${spent.length ? list("Where the money went", spent) : `<div class="card rep-list"><h3>${L("Where the money went")}</h3><p class="none">${L("Nothing yet.")}</p></div>`}
      </div>
      <div class="card"><h3>${L("Salaries")} · ${esc(monthName(p.month))}</h3>
        ${p.payroll.length ? `<div class="table-wrap"><table class="money-table"><thead><tr><th>${L("Name")}</th><th>${L("Job")}</th><th class="num">${L("Monthly salary")}</th><th class="num">${L("To pay")}</th></tr></thead><tbody>
        ${p.payroll.map(r => `<tr><td translate="no">${esc(r.name)}</td><td>${esc(roleWord(r))}</td><td class="num">${fmt(r.salary)}</td>
          <td class="num"><b>${fmt(r.pay)}</b>${r.days < r.monthDays ? `<br><small class="sub">${r.from ? `${L("started")} ${esc(r.from)}` : ""}${r.to ? ` ${L("left")} ${esc(r.to)}` : ""} · ${r.days}/${r.monthDays} ${L("days")}</small>` : ""}</td></tr>`).join("")}
        </tbody><tfoot><tr><td colspan="3">${L("Total")}</td><td class="num">${etb(p.expenses.salaries)}</td></tr></tfoot></table></div>`
        : `<p class="none">${L("No salaries yet. The general manager writes them on each staff member (Staff → Edit).")}</p>`}</div>
      <div class="rep-cols" style="margin-top:16px">
        ${listHtml({ title: "Goods bought", rows: p.bought.map(b => ({ label: `${b.item} (${fmt(b.qty)}${b.unit ? " " + b.unit : ""})`, v: b.total, unit: "ETB" })) })}
        <div class="card"><h3>${L("Last 6 months")}</h3><div class="table-wrap"><table class="money-table"><thead><tr><th>${L("Month")}</th><th class="num">${L("Income")}</th><th class="num">${L("Expenses")}</th><th class="num">${L("Profit")}</th></tr></thead><tbody>
          ${p.history.map(h => `<tr><td>${esc(monthName(h.month))}</td><td class="num">${fmt(h.income)}</td><td class="num">${fmt(h.expenses)}</td><td class="num ${h.profit < 0 ? "is-neg" : "is-pos"}">${h.profit < 0 ? "−" : "+"}${fmt(Math.abs(h.profit))}</td></tr>`).join("")}
          </tbody></table></div></div>
      </div>
      ${p.lost > 0 ? `<p class="sub small rep-hint">${L("Broken or spoiled this month")}: ${etb(p.lost)} (${L("at buying price; already counted in the goods bought")})</p>` : ""}`;
    if (p.owed > 0) $("#repPage").insertAdjacentHTML("beforeend", `<p class="sub small">${L("Meat supply customers still owe")}: <b>${etb(p.owed)}</b> (${L("counted as income when they pay")})</p>`);
    $$("#repPage [data-m]").forEach(b => b.addEventListener("click", () => { month = shiftMonth(month, +b.dataset.m); loadProfit(); }));
  }
  const uses = () => ["owner", "manager", "admin"].includes(role());

  async function load() {
    if (loading) return;
    loading = true;
    if (!data) $("#repPage").innerHTML = `<p class="none">${L("Loading…")}</p>`;
    try { data = (await A().api("report", { days })).report; } catch (err) { $("#repPage").innerHTML = `<p class="none error">${esc(err.message)}</p>`; loading = false; return; }
    loading = false;
    render();
  }

  // "{name} gave {r} stars" + { name, r } → text in the page's language
  const say = t => {
    let s = L(t.t);
    Object.keys(t.v || {}).forEach(k => { const v = k === "role" ? L(ROLE_WORDS[t.v[k]] || t.v[k]) : t.v[k]; s = s.split("{" + k + "}").join(typeof v === "number" ? fmt(v) : v); });
    return s;
  };

  function tileHtml(t) {
    const empty = t.v == null || t.v === "";
    const val = empty ? "–" : typeof t.v === "number" ? fmt(t.v) : esc(t.v);
    let ch = "";
    if (t.change != null && days > 1) {
      const up = t.change > 0, good = t.lowIsGood ? !up : up;
      ch = t.change === 0 ? `<span class="ch same">= ${L("same as before")}</span>`
        : `<span class="ch ${good ? "good" : "bad"}">${up ? "▲" : "▼"} ${Math.abs(t.change)}% <small>${L("vs the period before")}</small></span>`;
    }
    const unitBefore = t.unit === "ETB" ? `<small class="u">ETB</small> ` : "";
    const unitAfter = t.unit && t.unit !== "ETB" ? `<small class="u">${t.unit === "min" ? " " + L("min") : t.unit}</small>` : "";
    const of = t.of != null ? `<small class="u"> / ${fmt(t.of)}</small>` : "";
    const sub = t.sub != null && t.sub !== "" ? `<span class="sub small">${t.label === "Guest rating" ? `${fmt(t.sub)} ${L("reviews")}` : t.label === "Breakages" ? `${fmt(t.sub)} ${L("reports")}` : t.label === "Busiest waiter" ? `${fmt(t.sub)} ${L("rounds")}` : esc(t.sub)}</span>` : "";
    // A meter for shares: percentages, and "4 of 9 rooms"
    const share = empty ? null : t.unit === "%" ? t.v / 100 : t.of > 0 ? t.v / t.of : null;
    const meter = share == null ? "" : `<span class="meter" role="img" aria-label="${Math.round(share * 100)}%"><i style="width:${Math.max(0, Math.min(100, share * 100))}%"></i></span>`;
    return `<div class="rep-tile"><span class="lbl">${esc(L(t.label))}</span><b class="rep-num"${typeof t.v === "string" ? ' translate="no"' : ""}>${empty ? "–" : unitBefore + val + unitAfter + of}</b>${meter}${sub}${ch}</div>`;
  }

  // Bars per day; the last bar is today. Values above the bars only when there are few.
  function chartHtml(c) {
    if (!c || !c.points || !c.points.length) return "";
    const max = Math.max(1, ...c.points.map(p => p.v || 0)), few = c.points.length <= 8;
    const total = c.points.reduce((n, p) => n + (p.v || 0), 0);
    const avg = c.unit === "%" ? `${fmt(total / c.points.length)}%` : `${c.unit === "ETB" ? "ETB " : ""}${fmt(total / c.points.length)}`;
    return `<div class="card rep-chart"><h3>${esc(L(c.title))}</h3><span class="sub small">${L("Average per day")}: ${avg}</span>
      <div class="bars${few ? " few" : ""}">${c.points.map((p, i) => {
        const d = new Date(p.day + "T12:00:00");
        const lab = c.points.length <= 8 ? L(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]) : (i % Math.ceil(c.points.length / 8) === 0 ? String(d.getDate()) : "");
        return `<div class="bar-col" title="${esc(`${p.day}: ${c.unit === "ETB" ? "ETB " : ""}${fmt(p.v)}${c.unit === "%" ? "%" : ""}`)}">
          ${few ? `<span class="bv">${fmt(p.v)}</span>` : ""}<i style="height:${Math.round(((p.v || 0) / max) * 100)}%"></i><span class="bl">${lab}</span></div>`;
      }).join("")}</div></div>`;
  }

  // Ranked lists get a bar per row (length = share of the largest); stock rows show how close they are to the warn level
  function listHtml(l) {
    if (!l) return "";
    const max = Math.max(0, ...l.rows.map(r => +r.v || 0));
    const bar = r => {
      if (r.warn > 0) { const top = Math.max(r.warn * 3, r.v, 1); return `<span class="lvl is-low" aria-hidden="true"><i style="width:${Math.max(0, (r.v / top) * 100)}%"></i><em style="left:${(r.warn / top) * 100}%"></em></span>`; }
      return r.v != null && max > 0 && l.rows.length > 1 ? `<span class="rbar" aria-hidden="true"><i style="width:${(Math.max(0, +r.v) / max) * 100}%"></i></span>` : "";
    };
    return `<div class="card rep-list"><h3>${esc(L(l.title))}</h3>${l.rows.length ? `<ol>${l.rows.map(r => `<li><span translate="no">${esc(r.label)}</span>
      ${r.v != null ? `<b>${r.unit === "ETB" ? "ETB " : ""}${fmt(r.v)}${r.unit && r.unit !== "ETB" ? " " + esc(r.unit) : ""}</b>` : ""}${bar(r)}${r.note ? `<small translate="no">${esc(r.note)}</small>` : ""}</li>`).join("")}</ol>`
      : `<p class="none">${L("Nothing yet.")}</p>`}</div>`;
  }

  function attentionHtml(list, withDept) {
    if (!list || !list.length) return `<div class="rep-ok">✓ ${L("Nothing needs your attention here.")}</div>`;
    return `<div class="card rep-attn"><h3>${L("Needs attention")}</h3><ul>${list.map(t => `<li class="lv-${esc(t.level)}">${withDept && t.dept ? `<span class="pill">${esc(L(DEPTS[t.dept] || t.dept))}</span> ` : ""}${esc(say(t))}</li>`).join("")}</ul></div>`;
  }

  function render() {
    if (!data) return;
    const pages = PAGES.filter(p => data.pages[p[0]] || (p[0] === "profit" && data.money));
    if (!data.pages[page] && !(page === "profit" && data.money)) page = "today";
    $("#repTabs").innerHTML = pages.map(([k, n, icon]) => `<button type="button" role="tab" data-p="${k}" aria-selected="${k === page}" class="${k === page ? "active" : ""}"><span aria-hidden="true">${icon}</span> ${esc(L(n))}</button>`).join("");
    // opening Profit & pay always fetches fresh numbers (a purchase or sale may have just been written)
    $$("#repTabs [data-p]").forEach(b => b.addEventListener("click", () => { page = b.dataset.p; if (page === "profit") profit = null; render(); }));
    $("#repRange").hidden = page === "today" || page === "profit";
    if (page === "profit") { if (profit && profit.month === month) renderProfit(); else loadProfit(); return; }
    const p = data.pages[page];
    $("#repPage").innerHTML = `<div class="rep-tiles">${p.tiles.map(tileHtml).join("")}</div>` +
      attentionHtml(p.attention, page === "today") +
      `<div class="rep-cols">${chartHtml(p.chart)}${listHtml(p.list)}${listHtml(p.list2)}</div>` +
      (page === "today" ? `<p class="sub small rep-hint">${L("Open the other pages above for money, the restaurant, rooms, stock, the team and guests.")}</p>` : "");
  }

  $$("#repRange button").forEach(b => b.addEventListener("click", () => {
    days = +b.dataset.days;
    $$("#repRange button").forEach(x => x.classList.toggle("active", x === b));
    load();
  }));

  addEventListener("admin:start", () => { data = null; profit = null; page = "today"; view = ""; clearInterval(timer); });

  /* ---- Expenses (admin): the other costs of the month ---- */
  let expMonth = new Date().toISOString().slice(0, 7), exp = null;
  async function loadExp() {
    try { exp = (await A().api("listExpenses", { month: expMonth })).expenses; } catch (err) { $("#expList").innerHTML = `<p class="none error">${esc(err.message)}</p>`; return; }
    renderExp();
  }
  function renderExp() {
    $("#expMonth").textContent = monthName(expMonth);
    $("#expNext").disabled = expMonth >= new Date().toISOString().slice(0, 7);
    const f = $("#expForm").elements;
    if (!f.category.options.length) f.category.innerHTML = exp.categories.map(c => `<option value="${esc(c)}">${esc(L(c))}</option>`).join("");
    if (!f.day.value || f.day.value.slice(0, 7) !== expMonth) f.day.value = expMonth === new Date().toISOString().slice(0, 7) ? new Date().toISOString().slice(0, 10) : expMonth + "-01";
    const total = exp.rows.reduce((n, r) => n + r.amount, 0);
    $("#expList").innerHTML = exp.rows.length ? `<div class="table-wrap"><table class="money-table"><thead><tr><th>${L("Date")}</th><th>${L("What")}</th><th>${L("Note")}</th><th class="num">${L("Amount")}</th><th></th></tr></thead><tbody>
      ${exp.rows.map(r => `<tr data-id="${esc(r.id)}"><td>${esc(r.day)}</td><td>${esc(L(r.category))}</td><td translate="no">${esc(r.note)}</td><td class="num">${fmt(r.amount)}</td>
        <td class="staff-acts"><button type="button" class="link danger" data-del>${L("Delete")}</button></td></tr>`).join("")}
      </tbody><tfoot><tr><td colspan="3">${L("Total")}</td><td class="num">${etb(total)}</td><td></td></tr></tfoot></table></div>` : `<p class="none">${L("No other expenses this month.")}</p>`;
    $$("#expList [data-del]").forEach(b => b.addEventListener("click", async () => {
      if (!confirm(L("Delete this expense?"))) return;
      try { exp = (await A().api("deleteExpense", { id: b.closest("[data-id]").dataset.id, month: expMonth })).expenses; renderExp(); } catch (err) { A().toast(err.message, true); }
    }));
  }
  $("#expForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target.elements;
    $("#expMsg").textContent = "";
    if (!(+f.amount.value > 0)) { $("#expMsg").textContent = L("Write the amount."); f.amount.focus(); return; }
    try {
      exp = (await A().api("saveExpense", { day: f.day.value, category: f.category.value, amount: f.amount.value, note: f.note.value, month: f.day.value.slice(0, 7) })).expenses;
      expMonth = exp.month; f.amount.value = ""; f.note.value = "";
      renderExp(); A().toast(L("Added."));
    } catch (err) { $("#expMsg").textContent = err.message; }
  });
  $("#expPrev").addEventListener("click", () => { expMonth = shiftMonth(expMonth, -1); loadExp(); });
  $("#expNext").addEventListener("click", () => { expMonth = shiftMonth(expMonth, 1); loadExp(); });
  addEventListener("admin:view", e => { if (e.detail === "expenses" && ["admin", "finance"].includes(role())) loadExp(); });
  addEventListener("admin:view", e => {
    view = e.detail;
    clearInterval(timer);
    if (view !== "reports" || !uses()) return;
    profit = null;
    if (data) render();
    load();
    timer = setInterval(() => { if (!document.hidden && view === "reports") load(); }, 120000);
  });
  addEventListener("admin:stop", () => { clearInterval(timer); data = null; view = ""; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (view === "reports") render(); }, 0)));
})();
