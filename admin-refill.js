/* Admin page: when to order next (Goods in the store). The server (Forecast.gs) learns from the sales of every
   stock item and from how long the suppliers take, and says for each item when to order and how much.
   The inventory person (and the admin) can open an order to the supplier with those items in one press;
   once a day the inventory person gets a reminder when something has to be ordered. The manager only looks. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  const role = () => (A().asRole ? A().asRole() : (A().session() || {}).role);
  const SEES = ["admin", "inventory", "manager"];
  const ORDERS = () => ["admin", "inventory"].includes(role());
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const day = iso => { if (!iso) return ""; const d = new Date(iso + "T00:00:00"); return `${L(WD[d.getDay()])} ${A().dayLabel(iso)}`; };
  let fc = null, timer = null, view = "";
  const due = () => (fc ? fc.items.filter(i => ["late", "now", "soon"].includes(i.status)) : []);

  async function load() {
    if (!SEES.includes(role())) return;
    try { fc = await A().api("refillForecast"); } catch (_) { return; }
    remind();
    if (view === "store") render();
  }

  // once a day: the inventory person hears what has to be ordered today
  function remind() {
    if (role() !== "inventory" || (A().viewing && A().viewing())) return;
    const now = fc.items.filter(i => i.status === "late" || i.status === "now");
    if (!now.length) return;
    const key = "selam-refill-" + fc.today;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch (_) {}
    const names = now.slice(0, 4).map(i => i.name).join(", ") + (now.length > 4 ? ` +${now.length - 4}` : "");
    A().beep();
    A().toast(`🤖 ${L("Time to order")}: ${names}`, true);
    if ("Notification" in window && Notification.permission === "granted" && navigator.serviceWorker) {
      navigator.serviceWorker.getRegistration().then(r => r && r.showNotification(`🤖 ${L("Time to order")}`, { body: names, tag: "selam-refill", icon: "images/app-192.png" })).catch(() => {});
    }
  }

  const pill = i => ({
    late: `<span class="pill rf-late">⚠️ ${L("Order today: it runs out before a delivery can arrive")}</span>`,
    now: `<span class="pill rf-now">${L("Order today")}</span>`,
    soon: `<span class="pill rf-soon">${L("Order by")} ${esc(day(i.orderBy))}</span>`,
    ok: i.orderBy ? `<span class="sub small">${L("Order by")} ${esc(day(i.orderBy))}</span>` : `<span class="sub small">${L("Enough for months")}</span>`,
    learning: `<span class="sub small">${L("Still learning")} (${i.dataDays}/7 ${L("days")})</span>`,
    unused: `<span class="sub small">${L("Not used lately")}</span>`,
  })[i.status];
  const why = i => {
    if (!i.perDay) return "";
    const parts = [`${L("about")} ${fmt(i.perDay)}${i.unit ? " " + esc(i.unit) : ""} ${L("a day")}`];
    const busy = i.busyDays && i.busyDays.length ? i.busyDays : i.busyDay ? [i.busyDay] : [];
    if (busy.length) parts.push(`${L("more on")} ${busy.map(d => L(d)).join(", ")}`);
    parts.push(`${L("delivery")} ${i.leadDays} ${L(i.leadDays === 1 ? "day" : "days")}${i.leadLearned ? "" : " (" + L("guess") + ")"}`);
    return parts.join(" · ");
  };
  function row(i, check) {
    const unit = i.unit ? " " + esc(i.unit) : "";
    return `<tr data-id="${esc(i.id)}">${check ? `<td><input type="checkbox" data-pick${["late", "now", "soon"].includes(i.status) ? " checked" : ""} aria-label="${esc(i.name)}"></td>` : ""}
      <td class="rf-name"><b translate="no">${esc(i.name)}</b><br><span class="sub small">${why(i)}</span></td>
      <td class="num" data-l="${esc(L("Left (store + shelves)"))}"><span class="rf-v">${fmt(i.onHand)}${unit}${i.coming ? `<br><span class="sub small">+${fmt(i.coming)} ${L("ordered")}</span>` : ""}</span></td>
      <td data-l="${esc(L("Runs out"))}"><span class="rf-v">${i.runOut ? esc(day(i.runOut)) + `<br><span class="sub small">${L("in")} ${i.daysLeft} ${L(i.daysLeft === 1 ? "day" : "days")}</span>` : "–"}</span></td>
      <td data-l="${esc(L("When to order"))}"><span class="rf-v">${pill(i)}</span></td>
      <td class="num" data-l="${esc(L("How much to order"))}"><span class="rf-v">${i.qty ? `<b>${fmt(i.qty)}</b>${unit}` : "–"}</span></td>
      <td class="num" data-l="${esc(L("Accuracy"))}"><span class="rf-v">${i.accuracy == null ? "–" : i.accuracy + "%"}</span></td></tr>`;
  }
  function table(list, check) {
    return `<div class="table-wrap"><table class="rf-table"><thead><tr>${check ? "<th></th>" : ""}<th>${L("Item")}</th><th class="num">${L("Left (store + shelves)")}</th><th>${L("Runs out")}</th>
      <th>${L("When to order")}</th><th class="num">${L("How much to order")}</th><th class="num" title="${esc(L("How close its guesses for the last 7 days came to what was really used"))}">${L("Accuracy")}</th></tr></thead>
      <tbody>${list.map(i => row(i, check)).join("")}</tbody></table></div>`;
  }

  function render() {
    const box = $("#refillBox");
    if (!box) return;
    box.hidden = !fc || !SEES.includes(role());
    if (box.hidden) return;
    const d = due(), rest = fc.items.filter(i => !d.includes(i)), can = ORDERS();
    const learned = fc.items.filter(i => i.dataDays >= 7).length;
    box.innerHTML = `<div class="rf-head"><h3>🤖 ${L("When to order next")}</h3>
        <span class="sub small">${L("Learned from the sales of the last")} ${Math.min(fc.days, Math.max(0, ...fc.items.map(i => i.dataDays || 0)))} ${L("days")} · ${learned}/${fc.items.length} ${L("items learned")}</span></div>` +
      (d.length ? `<p class="rf-lead">${L("These should be ordered soon. The amounts last")} ${fc.cover} ${L("days after the delivery, with a safety margin.")}</p>` + table(d, can) +
        (can ? `<div class="rf-acts"><button type="button" class="btn" id="rfOrder">🛒 ${L("Order the ticked items")}</button></div>` : "")
        : `<p class="rf-lead ok">✓ ${L("Nothing has to be ordered in the next 3 days.")}</p>`) +
      (rest.length ? `<details class="rf-more"><summary>${L("All the other items")} (${rest.length})</summary>${table(rest, false)}</details>` : "") +
      `<details class="rf-how"><summary>ⓘ ${L("How it learns")}</summary><p class="sub small">${L("For every item it looks at what was sold or broken each day, gives the recent weeks more weight, and learns the busy days of the week. It learns how many days each supplier takes from the orders to suppliers you received. Then it counts the days forward from what is in the store and on the shelves (and what is already ordered) and finds the last day to order so the goods arrive before they run out. It needs at least 7 days of sales for an item, and gets better every week. Accuracy: how close its guesses for the last 7 days came to what was really used.")}</p></details>`;
    const ob = $("#rfOrder");
    if (ob) ob.addEventListener("click", () => {
      const pick = $$("#refillBox [data-pick]:checked").map(x => x.closest("[data-id]").dataset.id);
      const lines = fc.items.filter(i => pick.includes(i.id) && i.qty > 0).map(i => ({ id: i.id, qty: i.qty }));
      if (!lines.length) { A().toast(L("Tick at least one item."), true); return; }
      dispatchEvent(new CustomEvent("store:orderlines", { detail: lines }));
    });
  }

  addEventListener("admin:view", e => {
    view = e.detail;
    if (view === "store") { if (fc) render(); load(); }
    else { const b = $("#refillBox"); if (b && !SEES.includes(role())) b.hidden = true; }
  });
  addEventListener("admin:start", () => {
    fc = null; clearInterval(timer);
    if (!SEES.includes(role())) return;
    load();
    timer = setInterval(() => { if (!document.hidden || role() === "inventory") load(); }, 15 * 60000);
  });
  addEventListener("admin:stop", () => { fc = null; clearInterval(timer); });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (fc && view === "store") render(); }, 0)));
})();
