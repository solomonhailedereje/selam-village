/* Admin page: count differences. When the inventory person (or the bar, the kitchen) counts an item and finds
   more or less than the system expected, the admin, the owner, the general manager (without money) and finance
   are told at once: a sound and a message on any screen, a count on the tab, and a phone notification when
   alerts are on. The page lists every difference with who counted, where, and the value at the buying price. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  const role = () => (A().asRole ? A().asRole() : (A().session() || {}).role);
  const realRole = () => (A().session() || {}).role;
  const SEES = ["admin", "owner", "manager", "finance"];
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const PLACES = { store: "Store", bar: "Bar", kitchen: "Kitchen" };
  let data = null, days = 30, view = "", timer = null;
  const key = () => "selam-counts-seen-" + ((A().session() || {}).user || "");
  const seenSet = () => { try { const v = localStorage.getItem(key()); return v ? new Set(JSON.parse(v)) : null; } catch (_) { return null; } };
  const saveSeen = set => { try { localStorage.setItem(key(), JSON.stringify([...set].slice(-500))); } catch (_) {} };

  async function load() {
    if (!SEES.includes(realRole())) return;
    try { data = await A().api("countAlerts", { days }); } catch (_) { return; }
    news();
    if (view === "counts") render();
  }
  const qty = (n, c) => `${fmt(Math.abs(n))}${c.unit ? " " + c.unit : ""}`;
  const said = c => `${c.diff < 0 ? "−" : "+"}${qty(c.diff, c)} ${c.item} (${L(PLACES[c.place] || c.place)}${c.kind === "Delivery" ? " · " + L("Delivery from the store") : ""}, ${c.by})`;
  function news() {
    let seen = seenSet();
    if (!seen) { seen = new Set(data.counts.map(c => c.id)); saveSeen(seen); } // first time on this device: only what comes from now on
    const fresh = data.counts.filter(c => !seen.has(c.id));
    if (view === "counts") { data.counts.forEach(c => seen.add(c.id)); saveSeen(seen); }
    const unseen = view === "counts" ? 0 : fresh.length;
    $("#countBadge").hidden = !unseen; $("#countBadge").textContent = unseen;
    const tell = fresh.filter(c => !told.has(c.id));
    if (!tell.length) return;
    tell.forEach(c => told.add(c.id));
    A().beep();
    A().toast(`⚖️ ${L("Count difference")}: ${said(tell[0])}${tell.length > 1 ? ` +${tell.length - 1}` : ""}`, true);
    if ("Notification" in window && Notification.permission === "granted" && navigator.serviceWorker && (document.hidden || !document.hasFocus())) {
      navigator.serviceWorker.getRegistration().then(r => r && r.showNotification(`⚖️ ${L("Count difference")}`, { body: tell.map(said).join("\n"), tag: "selam-counts", icon: "images/app-192.png" })).catch(() => {});
    }
  }
  const told = new Set();

  function render() {
    if (!data) return;
    const list = data.counts, money = list.some(c => c.value !== undefined);
    const miss = list.filter(c => c.diff < 0), extra = list.filter(c => c.diff > 0);
    const sum = l => l.reduce((n, c) => n + (c.value || 0), 0);
    const tiles = [["Counts with a difference", fmt(list.length)], ["Missing", fmt(miss.length)], ["Extra", fmt(extra.length)]];
    if (money) tiles.push(["Missing value (ETB)", fmt(-sum(miss))], ["Extra value (ETB)", fmt(sum(extra))]);
    $("#countTiles").innerHTML = tiles.map(([k, v]) => `<div class="tile"><span>${esc(L(k))}</span><b>${esc(v)}</b></div>`).join("");
    $("#countList").innerHTML = list.length ? `<table><thead><tr><th>${L("Time")}</th><th>${L("Item")}</th><th>${L("Where")}</th><th>${L("Counted by")}</th>
      <th class="num">${L("System said")}</th><th class="num">${L("Counted")}</th><th class="num">${L("Difference")}</th>${money ? `<th class="num">${L("Value (ETB)")}</th>` : ""}</tr></thead><tbody>` +
      list.map(c => `<tr><td>${esc(c.time)}</td><td translate="no"><b>${esc(c.item)}</b></td><td>${esc(L(PLACES[c.place] || c.place))}${c.kind === "Delivery" ? `<br><span class="sub small">${esc(L("Delivery from the store"))}</span>` : ""}</td>
        <td translate="no">${esc(c.by)}</td><td class="num">${esc(qty(c.system, c))}</td><td class="num">${esc(qty(c.counted, c))}</td>
        <td class="num"><span class="${c.diff < 0 ? "cnt-miss" : "cnt-extra"}">${c.diff < 0 ? "−" : "+"}${esc(qty(c.diff, c))}</span><br><span class="sub small">${L(c.diff < 0 ? "missing" : "extra")}</span></td>
        ${money ? `<td class="num">${c.value == null ? "–" : (c.value > 0 ? "+" : "") + fmt(c.value)}</td>` : ""}</tr>`).join("") + `</tbody></table>`
      : `<p class="none">✓ ${L("No differences: every count matched the system.")}</p>`;
  }

  $$("#countRange button").forEach(b => b.addEventListener("click", () => {
    days = +b.dataset.days;
    $$("#countRange button").forEach(x => x.classList.toggle("active", x === b));
    load();
  }));
  addEventListener("admin:view", e => { view = e.detail; if (view === "counts") { if (data) { render(); news(); } load(); } });
  addEventListener("admin:start", () => {
    data = null; clearInterval(timer); told.clear();
    if (!SEES.includes(realRole())) return;
    load();
    timer = setInterval(load, 60000); // also in the background: a difference is news for the manager and finance
  });
  addEventListener("admin:stop", () => { data = null; clearInterval(timer); });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (data && view === "counts") render(); }, 0)));
})();
