/* Selam Village admin: Finance (finance officer, admin; the owner reads the monthly report).
   Reports (only read, with tabs on top): Overview · Taxes & government · Profit by dish · Stock check · All costs · Monthly report.
   Work (where things are written): Expenses (admin-reports.js) · Owed & to pay · Enter figures.
   All numbers come from one call ("finance") for the chosen month; the rules are in google-sheet/Finance.gs. */
(function () {
  "use strict";
  const A = () => window.SelamAdmin;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => A().esc(s), L = s => A().L(s);
  const role = () => (A().session() || {}).role;
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const fmt2 = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const etb = n => (A().lang() === "am" ? `${fmt(n)} ብር` : `ETB ${fmt(n)}`);
  const pct = n => (n == null ? "–" : `${n}%`);
  const VIEWS = ["finance", "fintax", "findishes", "finstock", "fincosts", "finbills", "finreport", "finentry"];
  const REPORTS = [["finance", "Overview", "📊"], ["fintax", "Taxes & government", "🏛"], ["findishes", "Profit by dish", "🍲"], ["finstock", "Stock check", "🔎"], ["fincosts", "All costs", "🧾"], ["finreport", "Monthly report", "📄"]];
  const writes = () => ["finance", "admin"].includes(role());
  const shiftMonth = (m, n) => { const d = new Date(m + "-15T12:00:00"); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
  const monthName = m => { if (A().lang() === "am" && window.EthCal) return EthCal.month(m); try { return new Date(m + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }); } catch (_) { return m; } };
  let fin = null, month = new Date().toISOString().slice(0, 7), view = "", loading = false;

  async function load() {
    if (loading) return;
    loading = true;
    const el = $(`.view[data-view="${view}"] .fin-body`);
    if (el && (!fin || fin.month !== month)) el.innerHTML = `<p class="none">${L("Loading…")}</p>`;
    try {
      const next = (await A().api("finance", { month })).finance;
      const same = fin && JSON.stringify(next) === JSON.stringify(fin); // nothing new: no redraw (keeps what is being typed)
      fin = next;
      if (!same || !$(`.view[data-view="${view}"] .fin-body`).children.length) render();
    }
    catch (err) { if (el) el.innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
    loading = false;
  }
  async function save(action, data, msg) {
    try { fin = (await A().api(action, Object.assign({ month }, data))).finance; render(); A().toast(L(msg || "Saved.")); return true; }
    catch (err) { A().toast(err.message, true); return false; }
  }
  function monthBar() {
    $$(".fin-month").forEach(el => {
      el.innerHTML = `<button type="button" class="btn btn-ghost btn-small" data-mm="-1" aria-label="${esc(L("Previous month"))}">‹</button><b>${esc(monthName(month))}</b>` +
        `<button type="button" class="btn btn-ghost btn-small" data-mm="1" aria-label="${esc(L("Next month"))}"${fin && fin.current ? " disabled" : ""}>›</button>`;
      el.querySelectorAll("[data-mm]").forEach(b => b.addEventListener("click", () => { month = shiftMonth(month, +b.dataset.mm); load(); }));
    });
  }
  const tile = (label, value, sub, cls) => `<div class="tile ${cls || ""}"><span>${esc(L(label))}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  const change = n => (n == null ? "" : `<span class="${n < 0 ? "is-neg" : "is-pos"}">${n < 0 ? "▼" : "▲"} ${Math.abs(n)}% ${esc(L("vs last month"))}</span>`);
  const late = d => (d > 0 ? ` <span class="late-tag">${esc(L("late"))} ${d} ${esc(L(d === 1 ? "day" : "days"))}</span>` : "");
  const money = n => `${n < 0 ? "−" : ""}${etb(Math.abs(n))}`;
  const signed = n => `<span class="${n < 0 ? "is-neg" : "is-pos"}">${n < 0 ? "−" : ""}${etb(Math.abs(n))}</span>`;

  function render() {
    if (!fin) return;
    monthBar();
    subTabs();
    ({ finance: renderOverview, fintax: renderTax, findishes: renderDishes, finstock: renderStock, fincosts: renderCosts, finbills: renderBills, finreport: renderReport, finentry: renderEntry }[view] || (() => {}))();
    $$(`.view[data-view="${view}"] [data-goto]`).forEach(b => b.addEventListener("click", () => A().openView(b.dataset.goto)));
  }
  // The report pages, side by side: one row of tabs on top of each (not for the owner, who reads only the monthly report)
  function subTabs() {
    const sec = $(`.view[data-view="${view}"]`);
    if (!sec || !REPORTS.some(r => r[0] === view) || role() === "owner") return;
    let nav = sec.querySelector(".fin-subtabs");
    if (!nav) { nav = document.createElement("nav"); nav.className = "fin-subtabs"; sec.querySelector(".bar").after(nav); }
    nav.setAttribute("aria-label", L("Finance reports"));
    nav.innerHTML = REPORTS.map(([v, name, icon]) => `<button type="button" data-sub="${v}" class="${v === view ? "active" : ""}"><span aria-hidden="true">${icon}</span> ${esc(L(name))}</button>`).join("");
    nav.querySelectorAll("[data-sub]").forEach(b => b.addEventListener("click", () => A().openView(b.dataset.sub)));
  }
  // a report shows the figure; it is changed on "Enter figures"
  const editLink = text => (writes() ? `<p class="fin-edit-link"><button type="button" class="link" data-goto="finentry">✏️ ${esc(L(text))}</button></p>` : "");

  /* ---------------- Overview ---------------- */
  function renderOverview() {
    const f = fin, r = f.ratios;
    const max = Math.max(1, ...f.history.map(h => Math.max(h.income, h.costs)));
    const ratio = (label, v, lo, hi, hint) => {
      const ok = v == null ? "" : v <= hi ? "rt-ok" : "rt-warn";
      return `<li class="ratio ${ok}"><span>${esc(L(label))}</span><b>${pct(v)}</b><small>${esc(L(hint))}</small></li>`;
    };
    $("#finOverview").innerHTML = `
      <div class="tiles">
        ${tile("Income (without VAT)", etb(f.income.total), change(r.incomeChange))}
        ${tile("Costs", etb(f.costs), esc(L("salaries, pension, goods, meat, bills")))}
        ${tile("Net profit", money(f.profit), `${esc(L("margin"))} ${pct(r.margin)} ${change(r.profitChange)}`, f.profit < 0 ? "is-bad" : "is-good")}
        ${tile("To the government", etb(f.toGovernment), esc(L("VAT, income tax, pension")))}
        ${tile("Customers owe us", etb(f.receivableTotal), `${f.receivables.length} ${esc(L("bills"))}`)}
        ${tile("We have to pay", etb(f.payableTotal), `${f.payables.filter(p => p.late).length} ${esc(L("late"))}`, f.payables.some(p => p.late) ? "is-bad" : "")}
      </div>
      <div class="fin-grid">
        <section class="card"><h3>${esc(L("Where the money comes from"))}</h3>
          <table class="money-table"><tbody>
            ${[["Restaurant & bar", f.income.restaurant], ["Rooms", f.income.rooms], ["Website food orders", f.income.food], ["Meat supply (bulk)", f.income.bulk]]
              .map(([k, v]) => `<tr><td>${esc(L(k))}</td><td class="num">${etb(v)}</td><td class="num sub">${f.income.total ? Math.round(v / f.income.total * 100) : 0}%</td></tr>`).join("")}
          </tbody><tfoot><tr><td>${esc(L("Total"))}</td><td class="num">${etb(f.income.total)}</td><td></td></tr></tfoot></table></section>
        <section class="card"><h3>${esc(L("Health check"))}</h3><ul class="ratios">
          ${ratio("Food & drink cost", r.foodCost, 25, 38, "of income · a restaurant aims for 28–35%")}
          ${ratio("Staff cost", r.labour, 20, 35, "salaries + pension · aim 25–35%")}
          ${ratio("Rent", r.rent, 0, 10, "aim under 10%")}
          <li class="ratio ${r.margin != null && r.margin < 5 ? "rt-warn" : "rt-ok"}"><span>${esc(L("Net margin"))}</span><b>${pct(r.margin)}</b><small>${esc(L("profit out of each 100 birr of income · aim 10% or more"))}</small></li>
        </ul></section>
      </div>
      <section class="card"><h3>${esc(L("The last 12 months"))}</h3>
        <div class="table-wrap fin-wrap"><table class="money-table fin-hist"><thead><tr><th>${esc(L("Month"))}</th><th class="num">${esc(L("Income"))}</th><th class="num">${esc(L("Costs"))}</th><th class="num">${esc(L("Profit"))}</th><th></th></tr></thead><tbody>
          ${f.history.map(h => `<tr${h.month === f.month ? ' class="is-now"' : ""}><td>${esc(monthName(h.month))}</td><td class="num">${fmt(h.income)}</td><td class="num">${fmt(h.costs)}</td><td class="num">${signed(h.profit)}</td>
            <td class="fin-bars"><span class="bar-in" style="width:${Math.round(h.income / max * 100)}%"></span><span class="bar-out" style="width:${Math.round(h.costs / max * 100)}%"></span></td></tr>`).join("")}
        </tbody></table></div><p class="sub small"><span class="key-in"></span> ${esc(L("Income"))} &nbsp; <span class="key-out"></span> ${esc(L("Costs"))}</p></section>
      <section class="card"><h3>${esc(L("Return on investment"))}</h3>
        ${f.roi ? `<div class="tiles">
          ${tile("Invested", etb(f.roi.investment), f.roi.investedOn ? esc(f.roi.investedOn) : "")}
          ${tile("Profit per year", money(f.roi.annualProfit), `${esc(L("from the last"))} ${f.roi.months} ${esc(L(f.roi.months === 1 ? "month" : "months"))}`, f.roi.annualProfit < 0 ? "is-bad" : "is-good")}
          ${tile("Return per year", pct(f.roi.percent), esc(L("profit per year ÷ invested")), f.roi.percent < 0 ? "is-bad" : "")}
          ${tile("Money back in", f.roi.paybackYears ? `${f.roi.paybackYears} ${esc(L("years"))}` : "–", esc(L("at this profit")))}
        </div>` : `<p class="sub">${esc(L("Write how much was invested in the company to see the return on investment."))}</p>`}
        ${editLink(f.roi ? "Change the amount invested" : "Write the amount invested")}
      </section>`;
  }

  /* ---------------- Taxes & government ---------------- */
  function renderTax() {
    const f = fin, v = f.vat, p = f.payroll, t = f.profitTax, w = f.withholding;
    $("#finTax").innerHTML = `
      <section class="card gov-sum"><h3>🏛 ${esc(L("To pay to the government for"))} ${esc(monthName(f.month))}</h3>
        <table class="money-table"><tbody>
          <tr><td>${esc(L("VAT"))}</td><td class="num">${etb(v.toPay)}</td><td>${esc(L("by"))} <b>${esc(v.due)}</b></td></tr>
          <tr><td>${esc(L("Employment income tax (withheld from salaries)"))}</td><td class="num">${etb(p.tax)}</td><td>${esc(L("by"))} <b>${esc(p.due)}</b></td></tr>
          <tr><td>${esc(L("Pension: 7% employees + 11% company"))}</td><td class="num">${etb(p.pension)}</td><td>${esc(L("by"))} <b>${esc(p.due)}</b></td></tr>
          ${w.agent ? `<tr><td>${esc(L("Withholding tax 3%"))}</td><td class="num">${etb(w.total)}</td><td>${esc(L("with the monthly declaration"))}</td></tr>` : ""}
        </tbody><tfoot><tr><td>${esc(L("Total"))}</td><td class="num">${etb(f.toGovernment)}</td><td></td></tr></tfoot></table>
        <p class="sub small">${esc(L("Profit tax is yearly: see the estimate below, and keep money aside every month."))}</p></section>

      <section class="card"><h3>${esc(L("VAT"))} ${f.rules.vat}%</h3>
        <table class="money-table"><tbody>
          <tr><td>${esc(L("Collected: restaurant & bar"))}</td><td class="num">${etb(v.restaurant)}</td></tr>
          <tr><td>${esc(L("Collected: meat supply"))}</td><td class="num">${etb(v.bulk)}</td></tr>
          <tr><td>${esc(L("Rooms and website food"))} <small class="sub">(${esc(L(v.roomsVat ? "VAT inside the price" : "VAT on top of the price"))})</small></td><td class="num">${etb(v.roomsFood)}</td></tr>
          <tr class="sum"><td>${esc(L("VAT collected (output)"))}</td><td class="num">${etb(v.output)}</td></tr>
          <tr><td>${esc(L("VAT paid on purchases (input), from suppliers' VAT invoices"))}</td><td class="num">${v.inputEntered ? etb(v.input) : `<span class="warn-text">${esc(L("not written yet"))}</span>`}</td></tr>
          <tr class="sum"><td><b>${esc(L(v.credit > 0 ? "VAT credit (carried to next month)" : "VAT to pay"))}</b></td><td class="num"><b>${etb(v.credit > 0 ? v.credit : v.toPay)}</b></td></tr>
        </tbody></table>
        ${!v.inputEntered ? `<p class="warn-text small">⚠ ${esc(L("Write the VAT shown on this month's supplier VAT invoices. At most it would be"))} ${etb(v.inputMax)} ${esc(L("(if every purchase had a VAT invoice)."))}</p>` : ""}
        ${editLink("Write the VAT paid on purchases")}
        <p class="sub small">${esc(L("Declare and pay every month, by the end of the next month, even when there is nothing to pay."))}</p></section>

      <section class="card"><h3>${esc(L("Salaries: income tax and pension"))}</h3>
        ${p.people.length ? `<div class="table-wrap fin-wrap"><table class="money-table"><thead><tr><th>${esc(L("Employee"))}</th><th class="num">${esc(L("Gross pay"))}</th><th class="num">${esc(L("Income tax"))}</th><th class="num">${esc(L("Pension 7%"))}</th><th class="num">${esc(L("Net pay"))}</th><th class="num">${esc(L("Company pension 11%"))}</th></tr></thead><tbody>
          ${p.people.map(x => `<tr><td translate="no">${esc(x.name)}${x.days < x.monthDays ? ` <small class="sub">(${x.days}/${x.monthDays} ${esc(L("days"))})</small>` : ""}</td><td class="num">${fmt2(x.gross)}</td><td class="num">${fmt2(x.tax)}</td><td class="num">${fmt2(x.pensionEmp)}</td><td class="num"><b>${fmt2(x.net)}</b></td><td class="num">${fmt2(x.pensionEr)}</td></tr>`).join("")}
        </tbody><tfoot><tr><td>${esc(L("Total"))}</td><td class="num">${fmt2(p.gross)}</td><td class="num">${fmt2(p.tax)}</td><td class="num">${fmt2(p.pensionEmp)}</td><td class="num">${fmt2(p.net)}</td><td class="num">${fmt2(p.pensionEr)}</td></tr></tfoot></table></div>`
          : `<p class="none">${esc(L("No salaries this month."))}</p>`}
        ${p.noSalary && p.noSalary.length ? `<p class="warn-text small">⚠ ${esc(L("No salary written for:"))} <span translate="no">${esc(p.noSalary.join(", "))}</span></p>` : ""}
        <details class="small"><summary>${esc(L("Income tax brackets (monthly salary)"))}</summary><table class="money-table"><thead><tr><th>${esc(L("Salary up to"))}</th><th class="num">${esc(L("Rate"))}</th><th class="num">${esc(L("Minus"))}</th></tr></thead><tbody>
          ${f.rules.brackets.map(b => `<tr><td>${b.upTo == null ? esc(L("above")) + " 14,000" : fmt(b.upTo)}</td><td class="num">${b.rate}%</td><td class="num">${fmt(b.deduct)}</td></tr>`).join("")}</tbody></table>
          <p class="sub">${esc(L("Tax = salary × rate − the amount in the last column. Income Tax Amendment Proclamation No. 1395/2025."))}</p></details></section>

      <section class="card"><h3>${esc(L("Profit tax (yearly)"))}</h3>
        <table class="money-table"><tbody>
          <tr><td>${esc(L("Fiscal year so far"))} <small class="sub">(${esc(L("from"))} ${esc(t.from)}, ${t.months} ${esc(L("months"))})</small></td><td></td></tr>
          <tr><td>${esc(L("Turnover (income without VAT)"))}</td><td class="num">${etb(t.turnover)}</td></tr>
          <tr><td>${esc(L("Profit"))}</td><td class="num">${signed(t.profit)}</td></tr>
          <tr><td>${esc(L("30% of the profit"))}</td><td class="num">${etb(t.normal)}</td></tr>
          <tr><td>${esc(L("Minimum tax: 2.5% of turnover"))}</td><td class="num">${etb(t.minimum)}</td></tr>
          <tr class="sum"><td><b>${esc(L("Estimated profit tax so far"))}</b>${t.usesMinimum ? ` <small class="warn-text">(${esc(L("the minimum applies"))})</small>` : ""}</td><td class="num"><b>${etb(t.estimate)}</b></td></tr>
          <tr><td>${esc(L("Keep aside each month"))}</td><td class="num">${etb(t.setAside)}</td></tr>
        </tbody></table>
        <p class="sub small">${esc(L("The fiscal year ends on"))} ${esc(t.yearEnd)} (${esc(L("Sene 30"))}); ${esc(L("declare and pay within 4 months, by about"))} ${esc(t.declareBy)}. ${esc(L("Your accountant adjusts for depreciation and items the law does not allow."))}</p></section>

      <section class="card"><h3>${esc(L("Withholding tax 3%"))}</h3>
        <p class="small">${esc(L(w.agent ? "Selam Village is a withholding agent (registered with the tax office)" : "Not a withholding agent: nothing is kept back."))}</p>${editLink("Change")}
        <p class="sub small">${esc(L("A withholding agent keeps 3% of a payment for goods of 20,000 birr or more, or services of 10,000 birr or more, gives the supplier a receipt and pays it to the tax office."))}</p>
        ${w.rows.length ? `<div class="table-wrap fin-wrap"><table class="money-table"><thead><tr><th>${esc(L("Date"))}</th><th>${esc(L("Supplier"))}</th><th>${esc(L("What"))}</th><th class="num">${esc(L("Amount"))}</th><th class="num">3%</th></tr></thead><tbody>
          ${w.rows.map(x => `<tr><td>${esc(x.day)}</td><td translate="no">${esc(x.to)}</td><td>${esc(x.what)} <small class="sub">${esc(L(x.kind))}</small></td><td class="num">${fmt(x.amount)}</td><td class="num">${fmt2(x.wht)}</td></tr>`).join("")}
        </tbody><tfoot><tr><td colspan="4">${esc(L("Total"))}</td><td class="num">${fmt2(w.total)}</td></tr></tfoot></table></div>` : `<p class="none">${esc(L("No payment this month reaches the limit."))}</p>`}</section>

      <section class="card fin-rules"><h3>📌 ${esc(L("Keep in mind"))}</h3><ul>
        <li>${esc(L("Every sale needs a receipt from the registered cash register (fiscal machine); these printouts do not replace it."))}</li>
        <li>${esc(L("Keep every supplier VAT invoice: without it the VAT you paid cannot be taken off."))}</li>
        <li>${esc(L("Salary income tax and pension are paid within 30 days after the month, with the list of employees."))}</li>
        <li>${esc(L("Late declarations and payments bring penalties and interest, even when the amount is small."))}</li>
        <li>${esc(L("Keep the books (sales, purchases, payroll, bank) for the tax office; they can check past years."))}</li>
        <li>${esc(L("Excise tax on beer and spirits is paid by the producer, not by Selam Village."))}</li>
      </ul><p class="sub small">${esc(L("Figures are estimates from the data in this system. Check with your accountant or the Ministry of Revenues before you declare: tax laws change."))}</p></section>`;
  }

  /* ---------------- Profit by dish ---------------- */
  function renderDishes() {
    const f = fin, name = d => (A().lang() === "am" ? d.am || d.name : d.name);
    const how = d => ({ recipe: L("from the recipe and stock prices"), meat: L("from the animals bought"), entered: L("written by hand") }[d.how] || "");
    const known = f.dishes.filter(d => d.profit != null);
    const best = known.filter(d => d.profit > 0).slice(0, 3), losers = known.filter(d => d.profit < 0), thin = known.filter(d => d.profit >= 0 && d.margin != null && d.margin < 30);
    const table = list => `<div class="table-wrap fin-wrap"><table class="money-table"><thead><tr><th>${esc(L("Dish"))}</th><th class="num">${esc(L("Sold"))}</th><th class="num">${esc(L("Offered"))}</th><th class="num">${esc(L("Income"))}</th><th class="num">${esc(L("Cost of one"))}</th><th class="num">${esc(L("Cost"))}</th><th class="num">${esc(L("Profit"))}</th><th class="num">${esc(L("Margin"))}</th></tr></thead><tbody>
      ${list.map(d => `<tr class="${d.profit != null && d.profit < 0 ? "is-loss" : ""}" data-dish="${esc(d.id)}"><td translate="no">${esc(name(d))}${d.how ? `<br><small class="sub">${esc(how(d))}</small>` : ""}</td><td class="num">${fmt2(d.qty)}${d.kg ? " kg" : ""}</td><td class="num">${d.offered ? fmt2(d.offered) : ""}</td><td class="num">${fmt(d.revenue)}</td>
        <td class="num">${d.how ? fmt2(d.unitCost) : `<span class="warn-text">?</span>`}</td>
        <td class="num">${d.how ? fmt(d.cost) : "–"}</td><td class="num">${d.profit == null ? "–" : signed(d.profit)}</td><td class="num">${pct(d.margin)}</td></tr>`).join("")}
    </tbody></table></div>`;
    const dishes = f.dishes.filter(d => d.kind === "dish"), bulk = f.dishes.filter(d => d.kind === "bulk");
    $("#finDishes").innerHTML = `
      <div class="fin-grid">
        <section class="card"><h3>🏆 ${esc(L("Earn the most"))}</h3>${best.length ? `<ol>${best.map(d => `<li translate="no">${esc(name(d))} · <b>${etb(d.profit)}</b> (${pct(d.margin)})</li>`).join("")}</ol>` : `<p class="none">–</p>`}</section>
        <section class="card"><h3>⚠ ${esc(L("Losing money or thin margin"))}</h3>${losers.length || thin.length ? `<ul>${losers.concat(thin).slice(0, 6).map(d => `<li translate="no">${esc(name(d))} · ${signed(d.profit)} (${pct(d.margin)})</li>`).join("")}</ul><p class="sub small">${esc(L("Raise the price, change the portion or the supplier, or watch for waste."))}</p>` : `<p class="none">${esc(L("None this month."))}</p>`}</section>
      </div>
      <p class="sub">${esc(L("Cost of one serving: from its recipe at the latest stock prices; meat dishes by the kilo from what the animals cost per kg (last 90 days); otherwise write it by hand. Income is without VAT; offered dishes count as cost without income."))}
        ${f.meatCost.perKg.ox || f.meatCost.perKg.goat || f.meatCost.perKg.sheep ? `<br>${esc(L("Meat per kg"))}: ${["ox", "goat", "sheep"].filter(a => f.meatCost.perKg[a]).map(a => `${esc(L(a))} ${etb(f.meatCost.perKg[a])}`).join(" · ")}` : ""}</p>
      <section class="card"><h3>${esc(L("Restaurant & bar"))}</h3>${dishes.length ? table(dishes) : `<p class="none">${esc(L("Nothing sold this month."))}</p>`}
        ${dishes.some(d => !d.how) ? editLink("Write the missing costs (?)") : ""}</section>
      ${bulk.length ? `<section class="card"><h3>${esc(L("Meat supply (bulk)"))}</h3>${table(bulk)}</section>` : ""}`;
  }

  /* ---------------- Stock check ---------------- */
  let onlyProblems = true;
  function renderStock() {
    const s = fin.stock, n = v => (v ? fmt2(v) : "");
    const list = s.items.filter(x => !onlyProblems || x.missing > 0 || x.broken > 0 || x.extra > 0 || (x.notCounted && (x.sold || x.got)));
    $("#finStock").innerHTML = `
      <div class="tiles">
        ${tile("Missing stock", etb(s.sum.missingValue), esc(L("at the buying price")), s.sum.missingValue > 0 ? "is-bad" : "")}
        ${tile("Broken or spilled", etb(s.sum.brokenValue), esc(L("reported by staff")))}
        ${tile("Stock value now", etb(s.sum.value), esc(L("store + shelves")))}
        ${tile("Not counted this month", String(s.sum.notCounted), esc(L("items sold but never counted")), s.sum.notCounted ? "is-bad" : "")}
      </div>
      <p class="sub">${esc(L("For each item: what came into the store, what the store sent to the bar or kitchen, what arrived there, what was sold, broken, and what the counts found. Missing = counted less than the system expects, or sent by the store but not received."))}</p>
      <label class="check small"><input type="checkbox" id="finOnlyProb"${onlyProblems ? " checked" : ""}> ${esc(L("Only items with a problem"))}</label>
      <div class="card">${list.length ? `<div class="table-wrap fin-wrap"><table class="money-table stock-check"><thead><tr><th>${esc(L("Item"))}</th><th>${esc(L("Where"))}</th>
        <th class="num">${esc(L("Into the store"))}</th><th class="num">${esc(L("Sent out"))}</th><th class="num">${esc(L("Arrived"))}</th><th class="num">${esc(L("Sold"))}</th><th class="num">${esc(L("Broken"))}</th>
        <th class="num">${esc(L("Count difference"))}</th><th class="num">${esc(L("Missing"))}</th><th class="num">ETB</th><th>${esc(L("Last counted"))}</th></tr></thead><tbody>
        ${list.map(x => `<tr class="${x.missing > 0 ? "is-loss" : ""}"><td translate="no">${esc(x.name)} <small class="sub">${esc(x.unit)}</small></td><td>${esc(L(x.store === "kitchen" ? "Kitchen" : "Bar"))}</td>
          <td class="num">${n(x.received)}</td><td class="num">${n(x.sent)}</td><td class="num">${n(x.got)}${x.transit > 0 ? ` <small class="warn-text">(−${fmt2(x.transit)})</small>` : ""}</td><td class="num">${n(x.sold)}</td><td class="num">${n(x.broken)}</td>
          <td class="num">${[x.storeCount ? `${esc(L("store"))} ${x.storeCount > 0 ? "+" : ""}${fmt2(x.storeCount)}` : "", x.shelfCount ? `${esc(L("shelf"))} ${x.shelfCount > 0 ? "+" : ""}${fmt2(x.shelfCount)}` : ""].filter(Boolean).join("<br>")}</td>
          <td class="num">${x.missing ? `<b>${fmt2(x.missing)}</b>` : ""}</td><td class="num">${x.missingValue ? fmt(x.missingValue) : ""}</td><td>${x.notCounted ? `<span class="warn-text">${esc(L("not this month"))}</span>` : esc(x.lastCount)}</td></tr>`).join("")}
      </tbody></table></div>` : `<p class="none">${esc(L("Nothing missing this month."))}</p>`}</div>`;
    $("#finOnlyProb").addEventListener("change", e => { onlyProblems = e.target.checked; renderStock(); });
  }

  /* ---------------- All costs ---------------- */
  function renderCosts() {
    const f = fin, e = f.expenses, inc = f.income.total;
    $("#finCosts").innerHTML = `
      ${e.missingBills.length ? `<p class="card warn-box">⚠ ${esc(L("Not written yet this month, but paid in the last months:"))} <b>${e.missingBills.map(c => esc(L(c))).join(", ")}</b>. ${esc(L("Add them under Expenses so the profit is right."))}</p>` : ""}
      <section class="card"><h3>${esc(L("Every cost of the month"))}</h3>
        <table class="money-table"><thead><tr><th>${esc(L("What"))}</th><th class="num">ETB</th><th class="num">${esc(L("of income"))}</th></tr></thead><tbody>
          ${e.lines.map(l => `<tr><td>${esc(L(l.what))}</td><td class="num">${fmt(l.amount)}</td><td class="num sub">${inc ? Math.round(l.amount / inc * 1000) / 10 + "%" : ""}</td></tr>`).join("")}
        </tbody><tfoot><tr><td>${esc(L("Total"))}</td><td class="num">${fmt(e.total)}</td><td class="num">${inc ? Math.round(e.total / inc * 100) + "%" : ""}</td></tr></tfoot></table>
        ${writes() ? `<p><button type="button" class="btn btn-ghost btn-small" id="finToExp">＋ ${esc(L("Add an expense (electricity, water, rent…)"))}</button></p>` : ""}</section>
      <section class="card"><h3>🔍 ${esc(L("Costs that are easy to miss"))}</h3>
        <table class="money-table"><tbody>${f.hidden.map(h => `<tr><td>${esc(L(h.key))}<br><small class="sub">${esc(L(h.note))}</small></td><td class="num">${fmt(h.amount)}</td></tr>`).join("")}</tbody></table>
        <p class="sub small">${esc(L("The employer pension is already counted in the costs above; the others are already inside the goods bought, but show money lost."))}</p></section>
      ${e.rows.length ? `<section class="card"><h3>${esc(L("Expenses written this month"))}</h3><div class="table-wrap fin-wrap"><table class="money-table"><thead><tr><th>${esc(L("Date"))}</th><th>${esc(L("What"))}</th><th>${esc(L("Note"))}</th><th class="num">ETB</th></tr></thead><tbody>
        ${e.rows.slice().sort((a, b) => a.day.localeCompare(b.day)).map(x => `<tr><td>${esc(x.day)}</td><td>${esc(L(x.category))}</td><td translate="no">${esc(x.note || "")}</td><td class="num">${fmt(x.amount)}</td></tr>`).join("")}</tbody></table></div></section>` : ""}`;
    const b = $("#finToExp");
    if (b) b.addEventListener("click", () => A().openView("expenses"));
  }

  /* ---------------- What is owed, both ways ---------------- */
  let justSaved = false;
  function renderBills() {
    const f = fin;
    // what is being typed in the bill form survives a refresh of the page
    const old = $("#finBillForm"), draft = old ? ["to", "what", "amount", "due"].reduce((o, k) => (o[k] = old.elements[k].value, o), {}) : null;
    const cats = ["Electricity", "Water", "Rent", "Internet & phone", "Gas & fuel", "Repairs", "Equipment", "Cleaning & supplies", "Transport", "Marketing", "Insurance", "Bank charges", "Licenses & fees", "Taxes & fees", "Loan repayment", "Other"];
    $("#finBills").innerHTML = `
      <section class="card"><h3>📥 ${esc(L("Customers owe us"))} · ${etb(f.receivableTotal)}</h3>
        ${f.receivables.length ? `<div class="table-wrap fin-wrap"><table class="money-table"><thead><tr><th>${esc(L("What"))}</th><th>${esc(L("Who"))}</th><th>${esc(L("Since"))}</th><th>${esc(L("Due"))}</th><th class="num">ETB</th></tr></thead><tbody>
          ${f.receivables.map(r => `<tr class="${r.late ? "is-loss" : ""}"><td>${esc(L(r.kind))} <small class="sub">${esc(r.ref)}</small></td><td translate="no">${esc(r.who)}${r.phone ? ` · <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>` : ""}</td><td>${esc(r.since)}</td><td>${esc(r.due || "–")}${late(r.late)}</td><td class="num">${fmt(r.amount)}</td></tr>`).join("")}
        </tbody></table></div>` : `<p class="none">${esc(L("Nobody owes anything."))}</p>`}</section>
      <section class="card"><h3>📤 ${esc(L("We have to pay"))} · ${etb(f.payableTotal)}</h3>
        ${f.payables.length ? `<div class="table-wrap fin-wrap"><table class="money-table"><thead><tr><th>${esc(L("What"))}</th><th>${esc(L("To"))}</th><th>${esc(L("Due"))}</th><th class="num">ETB</th><th></th></tr></thead><tbody>
          ${f.payables.map(p => `<tr class="${p.late ? "is-loss" : ""}" data-id="${esc(p.id || "")}"><td>${esc(L(p.kind))} · ${esc(p.what)}</td><td translate="no">${esc(p.to)}</td><td>${esc(p.due)}${late(p.late)}</td><td class="num">${fmt(p.amount)}</td>
            <td class="staff-acts">${p.kind === "Bill" && writes() ? `<select data-cat aria-label="${esc(L("Write it in the expenses as"))}"><option value="">${esc(L("Paid: don't add to expenses"))}</option>${cats.map(c => `<option value="${esc(c)}">${esc(L("Paid: expense"))} · ${esc(L(c))}</option>`).join("")}</select>
              <button type="button" class="btn btn-small" data-paid>${esc(L("Paid"))}</button> <button type="button" class="link danger small" data-del>${esc(L("Delete"))}</button>`
              : p.kind === "Salary" ? `<small class="sub">${esc(L("the owner ticks it on Salaries"))}</small>` : p.kind === "Government" ? `<small class="sub">${esc(L("from the Taxes page"))}</small>` : ""}</td></tr>`).join("")}
        </tbody></table></div>` : `<p class="none">${esc(L("Nothing to pay."))}</p>`}
        ${writes() ? `<form class="card bill-form" id="finBillForm" novalidate><h4>＋ ${esc(L("A bill to pay"))}</h4>
          <label class="field"><span>${esc(L("To (supplier, EEU, water office…)"))}</span><input name="to" maxlength="80" required></label>
          <label class="field"><span>${esc(L("What"))}</span><input name="what" maxlength="120" placeholder="${esc(L("Electricity bill, meat supplier…"))}"></label>
          <label class="field"><span>${esc(L("Amount (ETB)"))}</span><input name="amount" type="number" min="0" step="any" required></label>
          <label class="field"><span>${esc(L("Pay by"))}</span><input name="due" type="date" required value="${esc(f.today)}"></label>
          <button class="btn" type="submit">${esc(L("Add"))}</button><p class="msg" id="finBillMsg" role="alert"></p></form>` : ""}
      </section>
      ${f.bills.some(b => b.status === "Paid") ? `<details class="card"><summary>${esc(L("Bills paid"))}</summary><ul class="small">${f.bills.filter(b => b.status === "Paid").map(b => `<li translate="no">${esc(b.paidOn)} · ${esc(b.to)} · ${esc(b.what)} · ${fmt(b.amount)}</li>`).join("")}</ul></details>` : ""}`;
    const form = $("#finBillForm");
    if (form && draft && !justSaved) Object.keys(draft).forEach(k => { if (draft[k]) form.elements[k].value = draft[k]; });
    justSaved = false;
    if (form) form.addEventListener("submit", async e => {
      e.preventDefault();
      const x = form.elements;
      if (!x.to.value.trim() || !(+x.amount.value > 0) || !x.due.value) { $("#finBillMsg").textContent = L("Write who, the amount and the date."); return; }
      justSaved = true;
      if (!(await save("saveBill", { to: x.to.value, what: x.what.value, amount: x.amount.value, due: x.due.value }, "Added."))) justSaved = false;
    });
    $$("#finBills [data-paid]").forEach(b => b.addEventListener("click", () => {
      const row = b.closest("[data-id]");
      if (confirm(L("Mark this bill as paid?"))) save("payBill", { id: row.dataset.id, category: row.querySelector("[data-cat]").value }, "Paid.");
    }));
    $$("#finBills [data-del]").forEach(b => b.addEventListener("click", () => { if (confirm(L("Delete this bill?"))) save("deleteBill", { id: b.closest("[data-id]").dataset.id }); }));
  }

  /* ---------------- Enter figures: what the reports cannot know by themselves ---------------- */
  let entrySaved = "", entryMonth = "";
  function renderEntry() {
    // what is typed in the other form, not saved yet, stays when one form is saved
    const keep = {};
    ["finInVat", "finRoiForm"].forEach(id => { const fm = $("#" + id); if (fm && id !== entrySaved && entryMonth === fin.month && view === "finentry") [...fm.elements].forEach(x => { if (x.name) keep[id + "." + x.name] = x.type === "checkbox" ? x.checked : x.value; }); });
    entrySaved = "";
    const f = fin, v = f.vat, s = f.settings, name = d => (A().lang() === "am" ? d.am || d.name : d.name);
    const how = d => ({ recipe: L("from the recipe and stock prices"), meat: L("from the animals bought"), entered: L("written by hand") }[d.how] || L("not known: write it"));
    const dishes = f.dishes.filter(d => d.kind === "dish" && d.id).sort((a, b) => (a.how ? 1 : 0) - (b.how ? 1 : 0));
    $("#finEntry").innerHTML = `
      <div class="fin-grid">
        <form class="card" id="finInVat" novalidate><h3>🏛 ${esc(L("VAT paid on purchases"))} · ${esc(monthName(f.month))}</h3>
          <p class="sub small">${esc(L("Add up the VAT on this month's supplier VAT invoices. At most it would be"))} ${etb(v.inputMax)}.</p>
          <label class="field"><span>${esc(L("VAT on purchases (ETB)"))}</span><input name="v" type="number" min="0" step="any" value="${v.inputEntered ? esc(v.input) : ""}" placeholder="0"></label>
          <label class="check small"><input type="checkbox" name="roomsVat"${v.roomsVat ? " checked" : ""}> ${esc(L("Room prices and website food prices already include VAT"))}</label>
          <label class="check small"><input type="checkbox" name="withholding"${f.withholding.agent ? " checked" : ""}> ${esc(L("Selam Village is a withholding agent (registered with the tax office)"))}</label>
          <div class="form-foot"><button class="btn" type="submit">${esc(L("Save"))}</button></div></form>
        <form class="card" id="finRoiForm" novalidate><h3>💰 ${esc(L("Money invested in the company"))}</h3>
          <p class="sub small">${esc(L("Used for the return on investment."))}</p>
          <label class="field"><span>${esc(L("Total invested (ETB)"))}</span><input name="investment" type="number" min="0" step="any" value="${esc(s.investment || "")}"></label>
          <label class="field"><span>${esc(L("Since"))}</span><input name="investedOn" type="date" value="${esc(s.investedOn || "")}"></label>
          <div class="form-foot"><button class="btn" type="submit">${esc(L("Save"))}</button></div></form>
      </div>
      <section class="card"><h3>🍲 ${esc(L("Cost of one serving"))}</h3>
        <p class="sub small">${esc(L("Dishes sold this month. Write the cost where it is not known; a cost written here replaces the one from the recipe. Empty it to go back to the recipe."))}</p>
        ${dishes.length ? `<div class="table-wrap fin-wrap"><table class="money-table entry-dishes"><thead><tr><th>${esc(L("Dish"))}</th><th>${esc(L("Cost from"))}</th><th class="num">${esc(L("Cost of one (ETB)"))}</th></tr></thead><tbody>
          ${dishes.map(d => `<tr class="${d.how ? "" : "need"}" data-dish="${esc(d.id)}"><td translate="no">${esc(name(d))}</td><td class="sub small">${esc(how(d))}</td>
            <td class="num"><input data-cost type="number" min="0" step="any" value="${d.how ? esc(d.unitCost) : ""}" placeholder="${esc(L("cost?"))}" aria-label="${esc(L("Cost of one"))}"></td></tr>`).join("")}
        </tbody></table></div>` : `<p class="none">${esc(L("Nothing sold this month."))}</p>`}</section>`;
    entryMonth = f.month;
    Object.keys(keep).forEach(k => { const [id, n] = k.split("."), x = $("#" + id).elements[n]; if (x.type === "checkbox") x.checked = keep[k]; else x.value = keep[k]; });
    const iv = $("#finInVat");
    iv.addEventListener("submit", e => { e.preventDefault(); entrySaved = "finInVat"; save("saveFinSettings", { inputVat: iv.elements.v.value || 0, roomsVat: iv.elements.roomsVat.checked, withholding: iv.elements.withholding.checked }); });
    const fr = $("#finRoiForm");
    fr.addEventListener("submit", e => { e.preventDefault(); entrySaved = "finRoiForm"; save("saveFinSettings", { investment: fr.elements.investment.value || 0, investedOn: fr.elements.investedOn.value }); });
    $$("#finEntry [data-cost]").forEach(inp => inp.addEventListener("change", () => save("saveFinSettings", { dishId: inp.closest("[data-dish]").dataset.dish, dishCost: inp.value })));
  }

  /* ---------------- Monthly report (screen + print with the company's header) ---------------- */
  function reportHtml() {
    const f = fin, v = f.vat, p = f.payroll, row = (k, n, b) => `<tr${b ? ' class="b"' : ""}><td>${esc(L(k))}</td><td class="n">${typeof n === "number" ? fmt(n) : n}</td></tr>`;
    const known = f.dishes.filter(d => d.profit != null);
    return `
      <h2>${esc(L("Monthly finance report"))} · ${esc(monthName(f.month))}</h2>
      <h3>1. ${esc(L("Summary"))}</h3><table>${row("Income (without VAT)", f.income.total)}${row("Costs", f.costs)}${row("Net profit", f.profit, 1)}${row("Net margin", pct(f.ratios.margin))}
        ${row("Change in income vs last month", pct(f.ratios.incomeChange))}${f.roi ? row("Return on investment per year", pct(f.roi.percent)) : ""}</table>
      <h3>2. ${esc(L("Income"))}</h3><table>${row("Restaurant & bar", f.income.restaurant)}${row("Rooms", f.income.rooms)}${row("Website food orders", f.income.food)}${row("Meat supply (bulk)", f.income.bulk)}${row("Total", f.income.total, 1)}</table>
      <h3>3. ${esc(L("Costs"))}</h3><table>${f.expenses.lines.map(l => row(l.what, l.amount)).join("")}${row("Total", f.expenses.total, 1)}</table>
      <h3>4. ${esc(L("Taxes and the government"))}</h3><table>${row("VAT collected (output)", v.output)}${row("VAT paid on purchases (input)", v.input)}${row("VAT to pay", v.toPay, 1)}
        ${row("Employment income tax", p.tax)}${row("Pension 7% + 11%", p.pension)}${f.withholding.agent ? row("Withholding tax 3%", f.withholding.total) : ""}${row("Total to the government", f.toGovernment, 1)}
        ${row("Estimated profit tax, fiscal year so far", f.profitTax.estimate)}</table>
      <p class="note">${esc(L("VAT due by"))} ${esc(v.due)} · ${esc(L("income tax and pension due by"))} ${esc(p.due)}</p>
      <h3>5. ${esc(L("Payroll"))}</h3><table><tr class="h"><td>${esc(L("Employee"))}</td><td class="n">${esc(L("Gross"))}</td><td class="n">${esc(L("Tax"))}</td><td class="n">7%</td><td class="n">${esc(L("Net"))}</td></tr>
        ${p.people.map(x => `<tr><td>${esc(x.name)}</td><td class="n">${fmt2(x.gross)}</td><td class="n">${fmt2(x.tax)}</td><td class="n">${fmt2(x.pensionEmp)}</td><td class="n">${fmt2(x.net)}</td></tr>`).join("")}
        <tr class="b"><td>${esc(L("Total"))}</td><td class="n">${fmt2(p.gross)}</td><td class="n">${fmt2(p.tax)}</td><td class="n">${fmt2(p.pensionEmp)}</td><td class="n">${fmt2(p.net)}</td></tr></table>
      <h3>6. ${esc(L("Owed to us"))} (${etb(f.receivableTotal)})</h3><table>${f.receivables.slice(0, 25).map(r => `<tr><td>${esc(L(r.kind))} · ${esc(r.who)}${r.late ? ` · ${esc(L("late"))} ${r.late} ${esc(L("days"))}` : ""}</td><td class="n">${fmt(r.amount)}</td></tr>`).join("") || `<tr><td>–</td><td></td></tr>`}</table>
      <h3>7. ${esc(L("To pay"))} (${etb(f.payableTotal)})</h3><table>${f.payables.slice(0, 25).map(x => `<tr><td>${esc(x.due)} · ${esc(x.to)} · ${esc(x.what)}${x.late ? ` · ${esc(L("late"))}` : ""}</td><td class="n">${fmt(x.amount)}</td></tr>`).join("") || `<tr><td>–</td><td></td></tr>`}</table>
      <h3>8. ${esc(L("Stock losses"))}</h3><table>${row("Missing stock", f.stock.sum.missingValue)}${row("Broken or spilled", f.stock.sum.brokenValue)}${row("Offers to clients", f.hidden[1].amount)}
        ${f.stock.items.filter(x => x.missing > 0).slice(0, 10).map(x => row(`· ${x.name}: ${fmt2(x.missing)} ${x.unit}`, x.missingValue)).join("")}</table>
      <h3>9. ${esc(L("Dishes"))}</h3><table><tr class="h"><td>${esc(L("Earn the most"))}</td><td class="n">${esc(L("Profit"))}</td></tr>${known.slice(0, 5).map(d => row(d.name, d.profit)).join("")}
        ${known.filter(d => d.profit < 0).length ? `<tr class="h"><td>${esc(L("Losing money"))}</td><td></td></tr>${known.filter(d => d.profit < 0).map(d => row(d.name, d.profit)).join("")}` : ""}</table>
      <h3>10. ${esc(L("The last 12 months"))}</h3><table><tr class="h"><td>${esc(L("Month"))}</td><td class="n">${esc(L("Income"))}</td><td class="n">${esc(L("Costs"))}</td><td class="n">${esc(L("Profit"))}</td></tr>
        ${f.history.map(h => `<tr><td>${esc(h.month)}</td><td class="n">${fmt(h.income)}</td><td class="n">${fmt(h.costs)}</td><td class="n">${fmt(h.profit)}</td></tr>`).join("")}</table>
      <p class="note">${esc(L("Estimates from the data in the system; check with your accountant before declaring taxes."))}</p>`;
  }
  function renderReport() {
    $("#finReport").innerHTML = `<p><button type="button" class="btn" id="finPrint">🖨 ${esc(L("Print or save as PDF"))}</button></p><div class="card fin-report">${reportHtml()}</div>`;
    $("#finPrint").addEventListener("click", printReport);
  }
  function printReport() {
    const R = window.SelamReceipt, w = window.open("", "_blank", "width=900,height=1000");
    if (!w) { A().toast(L("The browser blocked the print window. Allow pop-ups for this page."), true); return; }
    const css = `body{font:12.5px/1.45 system-ui,Arial,sans-serif;margin:28px;color:#111;max-width:820px}.rh{text-align:center;border-bottom:2px solid #8b0000;padding-bottom:10px;margin-bottom:12px}
      .rh img{width:80px;height:80px;object-fit:contain}.rh h1{font-size:20px;margin:4px 0 0}.rh p{margin:1px 0;font-size:12px}.rh .tax{font-weight:bold}.doc{display:none}.meta p{margin:1px 0}
      h2{font-size:18px;margin:6px 0 10px}h3{font-size:14px;margin:16px 0 6px;color:#8b0000;border-bottom:1px solid #ddd;padding-bottom:3px}
      table{width:100%;border-collapse:collapse}td{padding:3px 4px;border-bottom:1px solid #eee}.n{text-align:right;white-space:nowrap}tr.b td{font-weight:bold;border-top:1px solid #999}tr.h td{font-weight:bold;background:#f5f0ea}
      .note{font-size:11px;color:#555}.rf{margin-top:18px;border-top:1px solid #ccc;padding-top:6px;font-size:11px;text-align:center}
      @page{size:A4;margin:14mm}h3{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid}`;
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(L("Monthly finance report"))} ${esc(fin.month)}</title><style>${css}</style>
      ${(p => (A().lang() === "am" && window.EthCal ? EthCal.html(p) : p))(R.head(fin.company, "", [[L("Prepared by"), (A().session() || {}).name], [L("Date"), new Date().toLocaleString("en-GB")]]) + reportHtml() + R.foot(fin.company))}
      <script>window.onload=()=>{setTimeout(()=>print(),300)}<\/script>`);
    w.document.close();
  }

  addEventListener("admin:view", e => {
    view = e.detail;
    if (!VIEWS.includes(view) || !["finance", "admin", "owner"].includes(role())) return;
    if (fin && fin.month === month) render();
    load();
  });
  addEventListener("admin:stop", () => { fin = null; view = ""; month = new Date().toISOString().slice(0, 7); });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (fin && VIEWS.includes(view)) render(); }, 0)));

  /* ---------------- Settings (admin): the screens of every role, one click each ---------------- */
  const ROLE_LIST = ["owner", "manager", "finance", "reception", "rooms", "kitchen", "butcher", "waiter", "barista", "cashier", "meatcashier", "inventory"];
  let roleOff = {}, roleSel = "waiter";
  // the screens a role has: the menu buttons that name it (data-roles)
  const screensOf = r => $$(".views button[data-roles]").filter(b => b.dataset.roles.split(" ").includes(r))
    .map(b => ({ view: b.dataset.view, name: b.cloneNode(true).childNodes[0].textContent.trim(), icon: b.dataset.icon || "" }));
  async function loadRoles() {
    try { roleOff = (await A().api("roleScreens")).off || {}; paintRoles(); } catch (err) { $("#roleMsg").textContent = err.message; }
  }
  function paintRoles() {
    const name = r => A().roleName(r), isOff = r => !!(roleOff[r] && roleOff[r].all);
    $("#roleChips").innerHTML = ROLE_LIST.map(r => `<button type="button" data-role="${r}" class="${r === roleSel ? "active" : ""}${isOff(r) ? " is-off" : ""}">${esc(L(name(r)))}${isOff(r) ? ` · ${esc(L("off"))}` : ""}</button>`).join("");
    $$("#roleChips [data-role]").forEach(b => b.addEventListener("click", () => { roleSel = b.dataset.role; paintRoles(); }));
    const list = screensOf(roleSel), o = roleOff[roleSel] || { views: [], all: false }, off = o.views || [];
    $("#roleHead").innerHTML = `<label class="gm-switch role-all"><input type="checkbox" id="roleAll"${o.all ? "" : " checked"}><span><b>${esc(L(name(roleSel)))}</b>: ${esc(L(o.all ? "switched off: these staff can't use anything" : "switched on"))}</span></label>`;
    $("#roleList").innerHTML = list.length ? list.map(s => `<label class="gm-switch${o.all ? " is-dim" : ""}"><input type="checkbox" value="${esc(s.view)}"${off.includes(s.view) ? "" : " checked"}${o.all ? " disabled" : ""}><span>${s.icon} ${esc(L(s.name))}</span></label>`).join("")
      : `<p class="none">${esc(L("This role has no screens of its own."))}</p>`;
    if (roleSel === "manager") $("#roleList").insertAdjacentHTML("beforeend", `<p class="sub small" style="grid-column:1/-1">${esc(L("More switches for the general manager are in the next box."))}</p>`);
    const saveNow = async () => {
      const data = { role: roleSel, all: !$("#roleAll").checked, off: $$("#roleList input:not(:checked)").map(x => x.value) };
      try { roleOff = (await A().api("saveRoleScreens", data)).off || {}; paintRoles(); A().toast(L("Saved.")); }
      catch (err) { $("#roleMsg").textContent = err.message; loadRoles(); }
    };
    $("#roleAll").addEventListener("change", saveNow);
    $$("#roleList input").forEach(x => x.addEventListener("change", saveNow));
  }
  addEventListener("admin:view", e => { if (e.detail === "settings" && A().isAdmin()) loadRoles(); });

  /* ---------------- Settings (admin): what the general manager can use ---------------- */
  const gm = $("#gmForm");
  if (!gm) return;
  async function loadGm() {
    try { paintGm((await A().api("managerFeatures")).features); } catch (err) { $("#gmMsg").textContent = err.message; }
  }
  function paintGm(list) {
    $("#gmList").innerHTML = list.map(f => `<label class="gm-switch"><input type="checkbox" name="f" value="${esc(f.key)}"${f.on ? " checked" : ""}><span>${esc(L(f.name))}</span></label>`).join("");
  }
  gm.addEventListener("submit", async e => {
    e.preventDefault();
    try { paintGm((await A().api("saveManagerFeatures", { on: $$("#gmList input:checked").map(x => x.value) })).features); A().toast(L("Saved. The general manager sees the change the next time they sign in.")); }
    catch (err) { $("#gmMsg").textContent = err.message; }
  });
  addEventListener("admin:view", e => { if (e.detail === "settings" && A().isAdmin()) loadGm(); });
})();
