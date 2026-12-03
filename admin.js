/* Selam Village admin page: visitors, orders and the menu editor.
   Everything is stored in the Google Sheet through the Apps Script in google-sheet/Code.gs. */
(() => {
  const URL_ = window.SELAM_SHEET_URL || "";
  const $ = sel => document.querySelector(sel);
  const $$ = sel => [...document.querySelectorAll(sel)];
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = n => Number(n || 0).toLocaleString("en-US");
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayLabel = iso => { const [, m, d] = iso.split("-").map(Number); return `${MONTHS[m - 1]} ${d}`; };

  const KINDS = { Catering: "Events & catering", Meat: "Meat supply", Rooms: "Rooms" };
  const STATUSES = ["New", "Called", "Confirmed", "Done", "Cancelled"];
  const CATS = { meat: "Ox & Goat", vegetarian: "Vegetarian", vegan: "Vegan (Fasting)", bar: "Bar & Coffee" };
  const TAGS = { "": "No label", signature: "Signature", chef: "Chef's pick", spicy: "Spicy", special: "House special",
    share: "For 2 to 4", vegetarian: "Vegetarian", vegan: "Vegan", ritual: "Ritual" };
  const ERRORS = {
    NO_PASSWORD: "No owner password has been set yet. In the Apps Script open Project Settings → Script properties and add ADMIN_PASSWORD (see google-sheet/SETUP.md).",
    WRONG_PASSWORD: "Wrong user name or password.",
    LOCKED: "Too many wrong passwords. Please wait 15 minutes and try again.",
    SESSION_EXPIRED: "You have been signed out. Please sign in again.",
    OWNER_ONLY: "Only an owner account can do this.",
    NOT_ALLOWED: "Your account can't do this. Ask the owner.",
    OWNER_CANCEL: "Only the owner can cancel after a booking or order has been confirmed. Ask the owner.",
    DOC_REQUIRED: "Please attach the guest's ID document (a photo or a PDF).",
    DOC_TOO_LARGE: "The ID document is too large. Use a photo, or a PDF under 5 MB.",
  };

  // { token, name, role, user } after signing in; kept for this browser tab only
  let session = null;
  try { session = JSON.parse(sessionStorage.getItem("selam-admin") || "null"); } catch (_) {}
  const isOwner = () => session && session.role === "owner";
  const ROLE_NAMES = { owner: "Owner", reception: "Reception", rooms: "Rooms coordinator", kitchen: "Kitchen coordinator", butcher: "Butcher" };
  const can = roles => !!session && (session.role === "owner" || roles.split(" ").includes(session.role));
  // Interface language (admin-i18n.js): L("English text") gives the text in the language chosen on this device
  const I18N = window.AdminI18n || { lang: () => "en", L: x => x, setLang() {} };
  const L = I18N.L;

  /* ================= API ================= */
  async function api(action, extra) {
    if (!URL_) throw new Error("The website is not connected to the Google Sheet yet: put the web-app URL in config.js (see google-sheet/SETUP.md).");
    let res;
    try {
      res = await fetch(URL_, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(Object.assign({ action, token: session && session.token }, extra)),
      });
    } catch (_) {
      throw new Error("Could not reach the Google Sheet. Check the internet connection and try again.");
    }
    let data;
    try { data = await res.json(); } catch (_) { throw new Error("The Google Sheet sent an unexpected answer. Is the Apps Script deployed as a web app?"); }
    if (!data.ok) {
      if (data.error === "SESSION_EXPIRED") signOut(ERRORS.SESSION_EXPIRED);
      throw new Error(L(ERRORS[data.error] || data.error || "Something went wrong."));
    }
    return data;
  }

  let toastTimer;
  function toast(text, isError) {
    const t = $("#toast");
    t.textContent = text;
    t.classList.toggle("error", !!isError);
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), isError ? 6000 : 2500);
  }

  /* ================= Sign in ================= */
  const loginForm = $("#loginForm");
  loginForm.addEventListener("submit", async e => {
    e.preventDefault();
    const btn = loginForm.querySelector("button");
    btn.disabled = true;
    $("#loginMsg").textContent = "Signing in…";
    try {
      const d = await api("login", { user: loginForm.elements.user.value.trim(), password: loginForm.elements.password.value });
      session = { token: d.token, name: d.name, role: d.role, user: d.user };
      sessionStorage.setItem("selam-admin", JSON.stringify(session));
      try { localStorage.setItem("selam-admin-ignore", loginForm.elements.ignore.checked ? "1" : "0"); } catch (_) {}
      showApp();
    } catch (err) {
      $("#loginMsg").textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
  try { loginForm.elements.ignore.checked = localStorage.getItem("selam-admin-ignore") !== "0"; } catch (_) {}

  function signOut(message) {
    session = null;
    sessionStorage.removeItem("selam-admin");
    document.querySelectorAll("dialog[open]").forEach(d => d.close());
    $("#app").hidden = true;
    $("#login").hidden = false;
    loginForm.elements.password.value = "";
    $("#loginMsg").textContent = message || "";
  }
  $("#logout").addEventListener("click", () => {
    if (menuDirty && !confirm(L("You have unsaved menu changes. Sign out anyway?"))) return;
    menuDirty = false;
    clearInterval(foodTimer);
    signOut();
  });

  function showApp() {
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#who").innerHTML = `${esc(session.name)} · <span>${ROLE_NAMES[session.role] || session.role}</span>`;
    $$("[data-owner]").forEach(b => { b.hidden = !isOwner(); });
    $$("[data-roles]").forEach(b => { b.hidden = !can(b.dataset.roles); });
    const butcher = session.role === "butcher";
    // The butcher sees only meat supply requests: no type filter needed
    $("#kindFilter").hidden = butcher;
    $(".view[data-view=orders] h2").textContent = L(butcher ? "Meat supply requests" : "Orders");
    openView(isOwner() ? "overview" : session.role === "kitchen" ? "kitchen" : butcher ? "orders" : "rooms");
    if (butcher) {
      loadOrders();
      clearInterval(foodTimer);
      foodTimer = setInterval(() => { if (!document.hidden) loadOrders(); }, 60000); // new requests show up by themselves
      return;
    }
    if (!can("reception kitchen")) { $("#foodBadge").hidden = true; return; } // rooms coordinator: no kitchen
    if (isOwner()) loadDashboard();
    if (can("reception")) loadOrders();
    if (isOwner()) loadRes(); // reception opens on Rooms, which loads them
    // The kitchen list refreshes by itself, so new orders show up (and ring) on any screen
    loadFood(true);
    clearInterval(foodTimer);
    foodTimer = setInterval(() => loadFood(true), 20000);
  }

  /* ================= Views ================= */
  function openView(name) {
    $$(".views button").forEach(x => x.classList.toggle("active", x.dataset.view === name));
    $$(".view").forEach(v => { v.hidden = v.dataset.view !== name; });
    if (name === "overview") drawCharts();
    if (name === "menu" && !menu) loadMenu();
    if (name === "staff") loadStaff();
    if (name === "rooms") loadRes();
    if (name === "kitchen") loadFood();
    if (name === "settings") loadPayment();
  }
  $$(".views button").forEach(b => b.addEventListener("click", () => openView(b.dataset.view)));

  /* ================= Charts ================= */
  const tip = $("#tip");
  const showTip = (html, x, y) => {
    tip.innerHTML = html;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.min(Math.max(8, x - w / 2), innerWidth - w - 8) + "px";
    tip.style.top = (y - tip.offsetHeight - 12 + scrollY) + "px";
  };
  const hideTip = () => { tip.hidden = true; };

  const niceMax = v => {
    if (v <= 4) return 4;
    const step = Math.pow(10, Math.floor(Math.log10(v / 4)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * step * 4 >= v) return m * step * 4;
    return v;
  };

  // Vertical bar chart, one series: rows = [{ label, value, tip }]
  function barChart(el, rows, opts = {}) {
    const W = el.clientWidth || 600, H = 220, L = 52, R = 8, T = 10, B = 26;
    const max = opts.max || niceMax(Math.max(0, ...rows.map(r => r.value)));
    const pw = W - L - R, ph = H - T - B, band = pw / Math.max(rows.length, 1);
    const bw = Math.max(1, band - 2), rad = Math.min(4, bw / 2);
    const y = v => T + ph - (v / max) * ph;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">`;
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i, yy = Math.round(y(v)) + 0.5;
      svg += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="gl${i === 0 ? " base" : ""}"/>`;
      svg += `<text x="${L - 8}" y="${yy + 4}" class="ytick">${fmt(v)}${opts.unit || ""}</text>`;
    }
    const every = Math.ceil(rows.length / Math.max(2, Math.floor(pw / 70)));
    rows.forEach((r, i) => {
      const x = L + i * band + 1, top = y(r.value), h = T + ph - top;
      if (r.value > 0) {
        const rr = Math.min(rad, h);
        svg += `<path class="bar" data-i="${i}" d="M${x},${T + ph} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${T + ph} Z"/>`;
      }
      if (i % every === 0) svg += `<text x="${x + bw / 2}" y="${H - 6}" class="xtick">${esc(r.label)}</text>`;
      svg += `<rect class="hit" data-i="${i}" x="${L + i * band}" y="${T}" width="${band}" height="${ph}"/>`;
    });
    el.innerHTML = svg + "</svg>";
    el.querySelectorAll(".hit").forEach(hit => {
      const i = +hit.dataset.i, bar = el.querySelector(`.bar[data-i="${i}"]`);
      hit.addEventListener("mouseenter", () => bar && bar.classList.add("on"));
      hit.addEventListener("mousemove", e => showTip(rows[i].tip, e.clientX, hit.getBoundingClientRect().top + (bar ? bar.getBoundingClientRect().top - hit.getBoundingClientRect().top : ph)));
      hit.addEventListener("mouseleave", () => { bar && bar.classList.remove("on"); hideTip(); });
    });
  }

  // Horizontal bars with the name and number in text: pairs = [[name, count], ...]
  function hbars(el, pairs, empty) {
    if (!pairs.length) { el.innerHTML = `<p class="none">${empty || "Nothing yet."}</p>`; return; }
    const max = Math.max(...pairs.map(p => p[1]));
    el.innerHTML = pairs.map(([name, n]) => `
      <div class="hbar"><div class="hbar-text"><span>${esc(name)}</span><b>${fmt(n)}</b></div>
      <div class="hbar-track"><div class="hbar-fill" style="width:${max ? Math.max(1.5, (n / max) * 100) : 0}%"></div></div></div>`).join("");
  }

  /* ================= Overview ================= */
  let days = 30, dash = null;
  $$("#range button").forEach(b => b.addEventListener("click", () => {
    $$("#range button").forEach(x => x.classList.toggle("active", x === b));
    days = +b.dataset.days;
    loadDashboard();
  }));

  const PAGE_NAMES = { "index.html": "Home", "story.html": "Our Story", "menu.html": "Menu", "halls.html": "Halls & Events",
    "rooms.html": "Rooms", "catering.html": "Catering", "meat-supply.html": "Meat Supply", "booking.html": "Booking page (after paying)" };

  async function loadDashboard() {
    $("#tiles").innerHTML = `<div class="tile loading">Loading…</div>`;
    try {
      dash = await api("dashboard", { days });
      if (!dash.visits) throw new Error("The Apps Script is an older version. Paste the new google-sheet/Code.gs and deploy a new version (see SETUP.md).");
    } catch (err) {
      $("#tiles").innerHTML = `<div class="tile error">${esc(err.message)}</div>`;
      return;
    }
    const v = dash.visits, o = dash.orders;
    const totalOrders = o.byType.Catering + o.byType.Meat + o.byType.Rooms;
    const period = days === 365 ? "in the last year" : `in the last ${days} days`;
    const tile = (label, value, note, cls) => `<div class="tile ${cls || ""}"><span>${label}</span><b>${value}</b><small>${note}</small></div>`;
    $("#tiles").innerHTML =
      tile("Page views", fmt(v.views), period) +
      tile("Visitors", fmt(v.visitors), "different people (devices)") +
      tile("New visitors", fmt(v.newVisitors), "first time on the website") +
      tile("Orders", fmt(totalOrders), period) +
      tile("Waiting for a call", fmt(o.waiting), "orders still marked New", o.waiting ? "alert" : "");

    hbars($("#pages"), v.pages.map(([p, n]) => [PAGE_NAMES[p] || p, n]), "No visits yet.");
    hbars($("#refs"), v.refs, "No visits yet.");
    hbars($("#langs"), v.langs, "No visits yet.");
    hbars($("#devices"), v.devices, "No visits yet.");
    hbars($("#orderTypes"), Object.keys(KINDS).map(k => [KINDS[k], o.byType[k]]));
    hbars($("#statuses"), Object.keys(o.statuses).map(k => [k, o.statuses[k]]).sort((a, b) => b[1] - a[1]), "No orders in this period.");
    renderRoomStats(dash.rooms);
    renderFoodStats(dash.food);
    $("#visitsTable").innerHTML = `<table><thead><tr><th>Day</th><th>Page views</th><th>Visitors</th></tr></thead><tbody>` +
      v.perDay.slice().reverse().map(d => `<tr><td>${d.day}</td><td>${fmt(d.views)}</td><td>${fmt(d.visitors)}</td></tr>`).join("") + `</tbody></table>`;
    drawCharts();
  }

  function renderRoomStats(r) {
    if (!r) return;
    const tile = (label, value, note, cls) => `<div class="tile ${cls || ""}"><span>${label}</span><b>${value}</b><small>${note}</small></div>`;
    $("#roomTiles").innerHTML =
      tile("Occupancy", `${r.occupancy}%`, `of ${r.totalRooms - r.outOfService} rooms in service`) +
      tile("Room nights sold", fmt(r.roomNights), `${fmt(r.dayUses)} day packages · avg. night stay ${r.avgNights} nights`) +
      tile("Bookings value", `${fmt(r.value)}`, `ETB · ${fmt(r.bookings)} confirmed bookings`) +
      tile("Paid", `${fmt(r.paid)}`, `ETB · ${fmt(r.paidOnline)} through telebirr`) +
      tile("Out of service", fmt(r.outOfService), `rooms today · ${fmt(r.cancelled)} cancelled bookings`, r.outOfService ? "alert" : "");
    hbars($("#byStay"), r.byStay, "No bookings in this period.");
    hbars($("#byPayment"), r.byPayment, "No bookings in this period.");
    hbars($("#bySource"), r.bySource, "No bookings in this period.");
    $("#occTable").innerHTML = `<table><thead><tr><th>Day</th><th>Rooms booked</th><th>In service</th><th>Occupancy</th></tr></thead><tbody>` +
      r.perDay.slice().reverse().map(d => `<tr><td>${d.day}</td><td>${d.occupied}</td><td>${d.inService}</td><td>${d.pct}%</td></tr>`).join("") + `</tbody></table>`;
  }

  function renderFoodStats(f) {
    if (!f) return;
    const tile = (label, value, note, cls) => `<div class="tile ${cls || ""}"><span>${label}</span><b>${value}</b><small>${note}</small></div>`;
    $("#foodTiles").innerHTML =
      tile("Food orders", fmt(f.orders), days === 365 ? "in the last year" : `in the last ${days} days`) +
      tile("Food sales", fmt(f.value), "ETB") +
      tile("Average order", fmt(f.orders ? Math.round(f.value / f.orders) : 0), "ETB") +
      tile("Time to ready", f.avgReadyMinutes == null ? "–" : `${f.avgReadyMinutes} min`, "average, from order to ready") +
      tile("Rejected or cancelled", fmt(f.rejected), "food orders", f.rejected ? "alert" : "");
    hbars($("#topDishes"), f.topDishes, "No food orders in this period.");
    hbars($("#foodTypes"), f.byType, "No food orders in this period.");
    hbars($("#foodPay"), f.byPayment, "No food orders in this period.");
    $("#foodTable").innerHTML = `<table><thead><tr><th>Day</th><th>Orders</th><th>Sales (ETB)</th></tr></thead><tbody>` +
      f.perDay.slice().reverse().map(d => `<tr><td>${d.day}</td><td>${fmt(d.orders)}</td><td>${fmt(d.value)}</td></tr>`).join("") + `</tbody></table>`;
  }

  function drawCharts() {
    if (!dash || !dash.visits || $(".view[data-view=overview]").hidden) return;
    if (dash.food) barChart($("#foodChart"), dash.food.perDay.map(d => ({
      label: dayLabel(d.day), value: d.value, tip: `<b>${dayLabel(d.day)}</b><br>ETB ${fmt(d.value)}<br>${fmt(d.orders)} orders`,
    })));
    if (dash.rooms) {
      barChart($("#occChart"), dash.rooms.perDay.map(d => ({
        label: dayLabel(d.day), value: d.pct, max: 100, unit: "%",
        tip: `<b>${dayLabel(d.day)}</b><br>${d.pct}% occupied<br>${d.occupied} of ${d.inService} rooms`,
      })), { max: 100, unit: "%" });
      barChart($("#valueChart"), dash.rooms.perDay.map(d => ({
        label: dayLabel(d.day), value: d.value, tip: `<b>${dayLabel(d.day)}</b><br>ETB ${fmt(d.value)} booked`,
      })));
    }
    barChart($("#visitsChart"), dash.visits.perDay.map(d => ({
      label: dayLabel(d.day), value: d.views,
      tip: `<b>${dayLabel(d.day)}</b><br>${fmt(d.views)} page views<br>${fmt(d.visitors)} visitors`,
    })));
    barChart($("#ordersChart"), dash.orders.perDay.map(d => ({
      label: dayLabel(d.day), value: d.Catering + d.Meat + d.Rooms,
      tip: `<b>${dayLabel(d.day)}</b><br>${fmt(d.Catering + d.Meat + d.Rooms)} orders` +
        Object.keys(KINDS).filter(k => d[k]).map(k => `<br>${KINDS[k]}: ${d[k]}`).join(""),
    })));
  }
  let resizeTimer;
  addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawCharts, 150); });

  /* ================= Orders ================= */
  let orders = [], kindFilter = "", statusFilter = "";
  $("#statusFilter").innerHTML += STATUSES.map(s => `<option>${s}</option>`).join("");
  $$("#kindFilter button").forEach(b => b.addEventListener("click", () => {
    $$("#kindFilter button").forEach(x => x.classList.toggle("active", x === b));
    kindFilter = b.dataset.kind;
    renderOrders();
  }));
  $("#statusFilter").addEventListener("change", e => { statusFilter = e.target.value; renderOrders(); });

  async function loadOrders() {
    if (!orders.length) $("#orderList").innerHTML = `<p class="none">Loading…</p>`;
    try {
      const d = await api("orders");
      orders = d.orders || [];
      const waiting = orders.reduce((n, sh) => n + sh.rows.filter(r => (r.values.Status || "New") === "New").length, 0);
      $("#newBadge").hidden = !waiting;
      $("#newBadge").textContent = waiting;
      if (d.sheetUrl) { $("#sheetLink").href = d.sheetUrl; $("#sheetLink").hidden = false; }
    } catch (err) {
      $("#orderList").innerHTML = `<p class="none error">${esc(err.message)}</p>`;
      return;
    }
    renderOrders();
  }

  const FIRST = ["Name", "Phone", "Email"];
  const SKIP = ["Received", "Status", ...FIRST];
  function renderOrders() {
    const list = [];
    orders.forEach(sheet => sheet.rows.forEach(r => list.push({ kind: sheet.kind, row: r.row, v: r.values })));
    const shown = list
      .filter(o => !kindFilter || o.kind === kindFilter)
      .filter(o => !statusFilter || (o.v.Status || "New") === statusFilter)
      .sort((a, b) => String(b.v.Received).localeCompare(String(a.v.Received)));
    if (!shown.length) { $("#orderList").innerHTML = `<p class="none">No orders${list.length ? " match these filters" : " yet"}.</p>`; return; }
    $("#orderList").innerHTML = shown.map(o => {
      const status = o.v.Status || "New";
      const opts = (STATUSES.includes(status) ? STATUSES : [status, ...STATUSES]).map(s => `<option${s === status ? " selected" : ""}>${esc(s)}</option>`).join("");
      const phone = o.v.Phone && o.v.Phone !== "-" ? `<a href="tel:${esc(o.v.Phone.replace(/[^\d+]/g, ""))}">${esc(o.v.Phone)}</a>` : "";
      const email = o.v.Email && o.v.Email !== "-" ? `<a href="mailto:${esc(o.v.Email)}">${esc(o.v.Email)}</a>` : "";
      const rest = Object.keys(o.v).filter(k => !SKIP.includes(k) && o.v[k] && o.v[k] !== "-")
        .map(k => `<div><dt>${esc(k)}</dt><dd data-tr>${esc(o.v[k])}</dd></div>`).join("");
      return `<article class="order status-${esc(status.toLowerCase())}">
        <header><span class="kind">${esc(KINDS[o.kind] || o.kind)}</span><time>${esc(o.v.Received)}</time>
          <select data-kind="${o.kind}" data-row="${o.row}" aria-label="Status">${opts}</select></header>
        <h3 translate="no">${esc(o.v.Name || "(no name)")}</h3>
        <p class="contact">${[phone, email].filter(Boolean).join(" · ")}</p>
        <dl>${rest}</dl>
        ${trButton()}
      </article>`;
    }).join("");
    bindTranslate($("#orderList"));
    $$("#orderList select").forEach(sel => sel.addEventListener("change", async () => {
      const kind = sel.dataset.kind, row = +sel.dataset.row, status = sel.value;
      sel.disabled = true;
      try {
        await api("setStatus", { kind, row, status });
        const rec = orders.find(s => s.kind === kind).rows.find(r => r.row === row);
        rec.values.Status = status;
        sel.closest(".order").className = `order status-${status.toLowerCase()}`;
        toast(`Marked as ${status}`);
        if (isOwner()) loadDashboard();
      } catch (err) {
        toast(err.message, true);
      } finally {
        sel.disabled = false;
      }
    }));
  }

  /* ================= Menu editor ================= */
  let menu = null, savedMenu = "", cat = "meat", menuDirty = false;
  const setDirty = d => { menuDirty = d; $("#saveBar").hidden = !d; };
  addEventListener("beforeunload", e => { if (menuDirty) { e.preventDefault(); e.returnValue = ""; } });

  $("#catTabs").innerHTML = Object.keys(CATS).map(c => `<button type="button" data-cat="${c}"${c === cat ? ' class="active"' : ""}>${CATS[c]}</button>`).join("");
  $$("#catTabs button").forEach(b => b.addEventListener("click", () => {
    $$("#catTabs button").forEach(x => x.classList.toggle("active", x === b));
    cat = b.dataset.cat;
    renderMenu();
  }));

  // Each dish keeps a fixed id, so orders and "sold out" marks still point to it after renaming
  const newId = () => "d" + Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  const withId = it => Object.assign({ price: "", order: false }, it, { id: it.id || newId() });

  async function loadMenu() {
    $("#dishList").innerHTML = `<p class="none">Loading…</p>`;
    $("#menuEditor").hidden = false;
    try {
      const d = await api("getMenu");
      menu = { items: (d.items || []).map(withId), covers: d.covers || {} };
    } catch (err) {
      $("#dishList").innerHTML = `<p class="none error">${esc(err.message)}</p>`;
      return;
    }
    savedMenu = JSON.stringify(menu);
    setDirty(false);
    renderMenu();
  }

  // Reads the dishes that are written in menu.html (and their Amharic text from i18n.js)
  $("#importMenu").addEventListener("click", async () => {
    try {
      const html = await (await fetch("menu.html", { cache: "no-store" })).text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      const AM = window.SELAM_AM || {};
      const rel = src => (src || "").replace(/^\.\//, "");
      const items = [], covers = {};
      doc.querySelectorAll(".menu-panel[data-panel]").forEach(panel => {
        const c = panel.dataset.panel;
        const cover = panel.querySelector(".panel-img img");
        if (cover) covers[c] = rel(cover.getAttribute("src"));
        panel.querySelectorAll("article.dish").forEach(a => {
          const p = a.querySelector("p"), tag = a.querySelector(".tag"), img = a.querySelector("img");
          items.push({
            cat: c,
            nameEn: (a.querySelector("h3 .lang-en") || a.querySelector("h3")).textContent.trim(),
            nameAm: (a.querySelector("h3 .lang-am") || {}).textContent?.trim() || "",
            descEn: p ? p.textContent.trim() : "",
            descAm: p && p.dataset.i18n ? AM[p.dataset.i18n] || "" : "",
            tag: tag && tag.dataset.i18n ? tag.dataset.i18n.replace(/^tag\./, "") : "",
            photo: img ? rel(img.getAttribute("src")) : "",
            show: true, id: newId(), price: "", order: false,
          });
        });
      });
      if (!items.length) throw new Error("No dishes found in menu.html");
      menu = { items, covers };
      setDirty(true);
      renderMenu();
      toast(`Copied ${items.length} dishes. Check them, then press "Save & publish".`);
    } catch (err) {
      toast("Could not read menu.html: " + err.message, true);
    }
  });

  $("#discard").addEventListener("click", () => {
    if (!confirm(L("Undo all changes since the last save?"))) return;
    menu = JSON.parse(savedMenu);
    setDirty(false);
    renderMenu();
  });

  $("#saveMenu").addEventListener("click", async () => {
    const btn = $("#saveMenu");
    const unnamed = menu.items.find(it => !it.nameEn.trim() && !it.nameAm.trim());
    if (unnamed) { toast(`Every dish needs a name (${CATS[unnamed.cat]}).`, true); return; }
    btn.disabled = true;
    btn.textContent = "Saving…";
    try {
      await api("saveMenu", menu);
      savedMenu = JSON.stringify(menu);
      setDirty(false);
      renderMenu();
      toast("Saved. The menu page shows the changes now.");
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = "Save & publish";
    }
  });

  $("#addDish").addEventListener("click", () => {
    menu.items.push({ cat, nameEn: "", nameAm: "", descEn: "", descAm: "", tag: "", photo: "", show: true, id: newId(), price: "", order: false });
    setDirty(true);
    renderMenu();
    const cards = $$("#dishList .dish-edit");
    cards[cards.length - 1].querySelector("input").focus();
  });

  // Shrinks the photo in the browser (max 1600 px, JPEG), then sends it to Google Drive
  async function uploadPhoto(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error("Please choose a photo.");
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("This photo format can't be opened. Please use JPG or PNG.")); i.src = url; });
      const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
      toast("Uploading photo…");
      const res = await api("upload", { name: file.name, mime: "image/jpeg", data });
      return res.url;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  $("#coverFile").addEventListener("change", async e => {
    const file = e.target.files[0];
    e.target.value = "";
    try {
      menu.covers[cat] = await uploadPhoto(file);
      setDirty(true);
      renderMenu();
      toast('Photo uploaded. Press "Save & publish" to put it on the website.');
    } catch (err) { toast(err.message, true); }
  });

  function renderMenu() {
    if (!menu) return;
    $("#menuEmpty").hidden = menu.items.length > 0;
    $("#menuEditor").hidden = !menu.items.length;
    const cover = menu.covers[cat];
    $("#coverImg").src = cover || "images/logo.png";
    const items = menu.items.filter(it => it.cat === cat);
    const tagOpts = sel => Object.keys(TAGS).map(k => `<option value="${k}"${k === sel ? " selected" : ""}>${TAGS[k]}</option>`).join("");
    $("#dishList").innerHTML = items.length ? items.map((it, i) => `
      <article class="card dish-edit${it.show ? "" : " off"}" data-i="${menu.items.indexOf(it)}">
        <div class="photo">
          ${it.photo ? `<img src="${esc(it.photo)}" alt="" onerror="this.classList.add('broken')">` : `<span class="nophoto">No photo</span>`}
          <label class="btn btn-ghost btn-small file">${it.photo ? "Change" : "Add"} photo<input type="file" accept="image/*" data-act="photo"></label>
          ${it.photo ? `<button type="button" class="link small" data-act="nophoto">Remove photo</button>` : ""}
        </div>
        <div class="fields">
          <label class="field"><span>Name (English)</span><input data-f="nameEn" value="${esc(it.nameEn)}"></label>
          <label class="field am"><span>Name (Amharic)</span><input data-f="nameAm" value="${esc(it.nameAm)}"></label>
          <label class="field"><span>Description (English)</span><textarea data-f="descEn" rows="3">${esc(it.descEn)}</textarea></label>
          <label class="field am"><span>Description (Amharic)</span><textarea data-f="descAm" rows="3">${esc(it.descAm)}</textarea></label>
          <div class="row">
            <label class="field inline"><span>Label</span><select data-f="tag">${tagOpts(it.tag)}</select></label>
            <label class="check"><input type="checkbox" data-f="show"${it.show ? " checked" : ""}> Show on the website</label>
          </div>
          <div class="row">
            <label class="field inline"><span>Price (ETB)</span><input data-f="price" type="number" min="0" step="1" value="${esc(it.price)}" class="price-in"></label>
            <label class="check"><input type="checkbox" data-f="order"${it.order ? " checked" : ""}> Can be ordered online</label>
            <span class="spacer"></span>
            <button type="button" class="icon" data-act="up" title="Move up"${i === 0 ? " disabled" : ""}>↑</button>
            <button type="button" class="icon" data-act="down" title="Move down"${i === items.length - 1 ? " disabled" : ""}>↓</button>
            <button type="button" class="link danger" data-act="delete">Delete</button>
          </div>
        </div>
      </article>`).join("") : `<p class="none">No dishes in this category. The tab is hidden on the website until you add one.</p>`;

    $$("#dishList .dish-edit").forEach(card => {
      const it = menu.items[+card.dataset.i];
      card.querySelectorAll("[data-f]").forEach(f => f.addEventListener(f.type === "checkbox" || f.tagName === "SELECT" ? "change" : "input", () => {
        it[f.dataset.f] = f.type === "checkbox" ? f.checked : f.dataset.f === "price" ? (f.value === "" ? "" : Math.max(0, Math.round(+f.value))) : f.value;
        if (f.dataset.f === "order" && f.checked && (it.price === "" || it.price == null)) toast(L("Set a price too: dishes without a price can't be ordered."), true);
        if (f.dataset.f === "show") card.classList.toggle("off", !f.checked);
        setDirty(true);
      }));
      const move = dir => {
        const list = menu.items.filter(x => x.cat === cat);
        const other = list[list.indexOf(it) + dir];
        const a = menu.items.indexOf(it), b = menu.items.indexOf(other);
        [menu.items[a], menu.items[b]] = [menu.items[b], menu.items[a]];
        setDirty(true);
        renderMenu();
      };
      card.querySelectorAll("[data-act]").forEach(el => {
        const act = el.dataset.act;
        if (act === "photo") el.addEventListener("change", async e => {
          const file = e.target.files[0];
          e.target.value = "";
          try {
            it.photo = await uploadPhoto(file);
            setDirty(true);
            renderMenu();
            toast('Photo uploaded. Press "Save & publish" to put it on the website.');
          } catch (err) { toast(err.message, true); }
        });
        else el.addEventListener("click", () => {
          if (act === "up") move(-1);
          if (act === "down") move(1);
          if (act === "nophoto") { it.photo = ""; setDirty(true); renderMenu(); }
          if (act === "delete" && confirm(`${L("Delete this dish?")} ${it.nameEn || it.nameAm || ""}`)) {
            menu.items.splice(menu.items.indexOf(it), 1);
            setDirty(true);
            renderMenu();
          }
        });
      });
    });
  }

  /* ================= Dialogs ================= */
  $$("dialog [data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
  $$("dialog").forEach(d => d.addEventListener("click", e => { if (e.target === d) d.close(); }));

  /* ================= Rooms: reservations ================= */
  let reservations = [], resFilter = "all", roomInfo = null;
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const RES_FILTERS = {
    all: ["All", () => true],
    pending: ["Waiting for confirmation", r => r.Status === "Pending"],
    paying: ["Paying with telebirr", r => r.Status === "Awaiting payment"],
    arriving: ["Arriving today", r => r.Status === "Confirmed" && r["Check in"] <= todayIso()],
    inhouse: ["Staying now", r => r.Status === "Checked in"],
    leaving: ["Leaving today", r => r.Status === "Checked in" && r["Check out"] <= todayIso()],
    upcoming: ["Upcoming", r => r.Status === "Confirmed" && r["Check in"] > todayIso()],
  };
  const statusClass = st => "st-" + String(st || "").toLowerCase().replace(/\s+/g, "-");
  const nights = r => Math.max(0, Math.round((new Date(r["Check out"]) - new Date(r["Check in"])) / 864e5));
  // Two packages: Day package (day only) and Night package (per night). Older rows say "Day use" / "Overnight".
  const isDay = r => /day/i.test(r["Stay type"] || "");
  const pkgName = r => (isDay(r) ? "Day package" : "Night package");
  const stayText = r => isDay(r) ? `${r["Check in"]}` : `${r["Check in"]} → ${r["Check out"]}`;
  const stayNote = r => isDay(r) ? "Day package" : `Night package · ${nights(r)} night${nights(r) === 1 ? "" : "s"}`;
  const money = v => (v !== "" && v != null && !isNaN(v) ? `ETB ${fmt(v)}` : "");

  function renderCalendar() {
    if (!roomInfo || !roomInfo.calendar) return;
    const types = [["room", "Rooms"]];
    $("#cal").innerHTML = `<table><thead><tr><th></th>${roomInfo.calendar.map(c => {
      const d = new Date(c.day + "T00:00:00");
      return `<th>${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]}<br>${dayLabel(c.day)}</th>`;
    }).join("")}</tr></thead><tbody>${types.map(([k, name]) => `<tr><th>${name}</th>${roomInfo.calendar.map(c => {
      const free = c[k], total = c[k + "Total"];
      const cls = free === 0 ? "full" : free <= Math.ceil(total / 4) ? "low" : "";
      return `<td class="${cls}" title="${free} of ${total} rooms free on ${c.day}">${free}<small>/${total}</small></td>`;
    }).join("")}</tr>`).join("")}</tbody></table>`;
  }

  async function loadRes() {
    if (!reservations.length) $("#resList").innerHTML = `<p class="none">Loading…</p>`;
    try {
      const d = await api("listRes");
      reservations = d.reservations || [];
      roomInfo = { settings: d.settings, calendar: d.calendar, telebirr: d.telebirr };
      renderCalendar();
    } catch (err) {
      $("#resList").innerHTML = `<p class="none error">${esc(err.message)}</p>`;
      return;
    }
    renderRes();
  }

  function renderRes() {
    const pending = reservations.filter(RES_FILTERS.pending[1]).length;
    $("#pendingBadge").hidden = !pending;
    $("#pendingBadge").textContent = pending;
    $("#resChips").innerHTML = Object.keys(RES_FILTERS).map(k =>
      `<button type="button" data-f="${k}"${k === resFilter ? ' class="active"' : ""}>${RES_FILTERS[k][0]} <span>${reservations.filter(RES_FILTERS[k][1]).length}</span></button>`).join("");
    $$("#resChips button").forEach(b => b.addEventListener("click", () => { resFilter = b.dataset.f; renderRes(); }));
    const q = $("#resSearch").value.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    const list = reservations.filter(RES_FILTERS[resFilter][1]).filter(r => !q ||
      [r.Code, r["Full name"], r.Email, r["ID number"], r["Room number"]].some(v => String(v || "").toLowerCase().includes(q)) ||
      (qDigits.length >= 3 && String(r.Phone || "").replace(/\D/g, "").includes(qDigits)));
    if (!list.length) {
      $("#resList").innerHTML = `<p class="none">${reservations.length ? "No reservations match." : "No reservations yet. Press “+ New reservation” to add one."}</p>`;
      return;
    }
    $("#resList").innerHTML = list.slice(0, 300).map(r => `
      <button type="button" class="res-row" data-code="${esc(r.Code)}">
        <span class="res-main"><b translate="no">${esc(r["Full name"])}</b><small>${esc(r.Phone)}${r["ID number"] ? " · ID " + esc(r["ID number"]) : ""}</small></span>
        <span class="res-dates">${esc(stayText(r))}<small>${stayNote(r)}${r["Room number"] ? " · No. " + esc(r["Room number"]) : ""}${r.Price ? " · " + money(r.Price) : ""}</small></span>
        <span class="res-code">${esc(r.Code)}<small>${esc(r.Source)}</small></span>
        <span class="pill ${statusClass(r.Status)}">${esc(r.Status)}</span>
      </button>`).join("");
    $$("#resList .res-row").forEach(b => b.addEventListener("click", () => openRes(b.dataset.code)));
  }
  let searchTimer;
  $("#resSearch").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(renderRes, 120); });

  // QR code as a PNG data URL (the code only, e.g. "SV-K7P3QX")
  function qrDataUrl(text, px = 8) {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount(), margin = 4, size = (n + margin * 2) * px;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) ctx.fillRect((k + margin) * px, (r + margin) * px, px, px);
    return c.toDataURL("image/png");
  }
  const qrBase64 = code => qrDataUrl(code).split(",")[1];

  function replaceRes(res) {
    const i = reservations.findIndex(r => r.Code === res.Code);
    if (i >= 0) reservations[i] = res; else reservations.unshift(res);
    renderRes();
  }

  function openRes(code) {
    const r = reservations.find(x => x.Code === code);
    if (!r) { toast(`No reservation with the code ${code}`, true); return; }
    const hasQr = ["Confirmed", "Checked in", "Checked out"].includes(r.Status);
    const info = [["Phone", r.Phone], ["Email", r.Email], ["Nationality", r.Nationality], ["ID type", r["ID type"]], ["ID number", r["ID number"]],
      ["Home address", r["Home address"]], ["Package", isDay(r) ? `Day package (${roomInfo ? roomInfo.settings.dayHours : ""})` : `Night package · ${nights(r)} night${nights(r) === 1 ? "" : "s"}`],
      ["Room number", r["Room number"]], [isDay(r) ? "Date" : "Check in", r["Check in"]],
      ["Check out", isDay(r) ? "" : r["Check out"]], ["Guests", r.Guests], ["Rooms", r.Rooms],
      ["Price", money(r.Price)], ["Payment", r.Payment], ["Paid", money(r.Paid)],
      ["Hold until", r.Status === "Awaiting payment" ? r["Hold until"] : ""], ["Notes", r.Notes],
      ["Booked", `${r.Received} · ${r.Source}${r["Created by"] && r["Created by"] !== r.Source ? " (" + r["Created by"] + ")" : ""}`], ["Email language", r.Language]]
      .filter(([, v]) => v !== "" && v != null);
    const today = todayIso();
    // After confirmation, only the owner can cancel (for mistakes); reception sees why the button is missing
    const ownerCancel = isOwner() ? `<button type="button" class="link danger" data-st="Cancelled">Cancel booking</button>`
      : `<span class="none small">Only the owner can cancel a confirmed booking.</span>`;
    const room = `<label class="field inline"><span>Room number</span><input id="roomNo" value="${esc(r["Room number"])}" size="6"></label>`;
    const actions = {
      "Awaiting payment": `<span class="none">The guest is paying with telebirr. The booking confirms itself when the payment arrives.</span><button type="button" class="link danger" data-st="Cancelled">Cancel booking</button>`,
      Pending: `${room}<button type="button" class="btn" data-st="Confirmed">Confirm${r.Email ? " &amp; email QR code" : ""}</button><button type="button" class="link danger" data-st="Cancelled">Cancel booking</button>`,
      Confirmed: `${room}<button type="button" class="btn" data-st="Checked in">Check in</button>${ownerCancel}`,
      "Checked in": `<button type="button" class="btn" data-st="Checked out">Check out</button>${ownerCancel}`,
      "Checked out": `<button type="button" class="link" data-st="Checked in">Undo check-out</button>`,
      Cancelled: `<button type="button" class="link" data-st="Pending">Reopen</button>`,
    }[r.Status] || "";
    let warn = "";
    if (r.Status === "Confirmed" && r["Check in"] !== today) warn = r["Check in"] > today ? `Arrives on ${r["Check in"]}, not today.` : `Was due to arrive on ${r["Check in"]}.`;
    if (r.Status === "Checked in" && r["Check out"] < today) warn = `Was due to leave on ${r["Check out"]}.`;
    const due = (Number(r.Price) || 0) - (Number(r.Paid) || 0);
    if (["Confirmed", "Checked in"].includes(r.Status) && r.Price && due > 0) warn += `${warn ? " " : ""}Still to pay: ETB ${fmt(due)} (record it with “Edit details”).`;

    $("#resTitle").innerHTML = `<span translate="no">${esc(r["Full name"])}</span> <span class="pill ${statusClass(r.Status)}">${esc(r.Status)}</span>`;
    $("#resBody").innerHTML = `
      <div class="res-detail">
        <div class="res-qr">
          ${hasQr ? `<img src="${qrDataUrl(r.Code)}" alt="QR code ${esc(r.Code)}" width="180" height="180">` : `<div class="qr-wait">The QR code is made when the booking is confirmed.</div>`}
          <b class="code">${esc(r.Code)}</b>
          ${hasQr ? `<div class="qr-actions"><button type="button" class="link small" data-act="print">Print</button>
            <a class="link small" download="${esc(r.Code)}.png" href="${qrDataUrl(r.Code)}">Download</a>
            ${r.Email ? `<button type="button" class="link small" data-act="email">Email again</button>` : ""}</div>` : ""}
        </div>
        <dl class="res-info">${info.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd${["Notes", "Home address", "Nationality"].includes(k) ? " data-tr" : ""}>${k === "Phone" ? `<a href="tel:${esc(String(v).replace(/[^\d+]/g, ""))}">${esc(v)}</a>` : esc(v)}</dd></div>`).join("")}</dl>
      </div>
      ${warn ? `<p class="warn">${esc(warn)}</p>` : ""}
      ${r.Notes || r["Home address"] ? trButton() : ""}
      <div class="res-actions">${actions}<span class="spacer"></span><button type="button" class="btn btn-ghost" data-act="edit">Edit details</button></div>
      <div class="doc-box">
        <h3>ID document</h3>
        ${r.hasDoc ? `<button type="button" class="btn btn-ghost btn-small" data-act="doc">Show ID document</button><div id="docView"></div>` : `<p class="none">No document. Use “Edit details” to add one.</p>`}
      </div>
      <details class="history"><summary>History</summary><pre>${esc(r.History)}</pre></details>`;

    const body = $("#resBody");
    bindTranslate(body);
    body.querySelectorAll("[data-st]").forEach(b => b.addEventListener("click", async () => {
      const status = b.dataset.st;
      if (status === "Cancelled" && !confirm(L("Cancel this booking?"))) return;
      if (status === "Checked in" && r["Check in"] > today && !confirm(`${L("This guest is booked from a later date. Check in today anyway?")} (${r["Check in"]})`)) return;
      const roomNo = $("#roomNo");
      const extra = { code: r.Code, status };
      if (roomNo) extra.roomNumber = roomNo.value;
      if (status === "Confirmed") extra.qr = qrBase64(r.Code);
      b.disabled = true;
      try {
        const d = await api("setResStatus", extra);
        replaceRes(d.reservation);
        toast(status === "Confirmed" ? (d.emailed ? "Confirmed. QR code emailed to the guest." : "Confirmed. No email address: print or show the QR code.") : `Marked as ${status}`);
        openRes(r.Code);
      } catch (err) { toast(err.message, true); b.disabled = false; }
    }));
    body.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", async () => {
      const act = b.dataset.act;
      if (act === "edit") { $("#resModal").close(); openResForm(r); }
      if (act === "print") printQr(r);
      if (act === "email") {
        b.disabled = true;
        try { await api("sendQr", { code: r.Code, qr: qrBase64(r.Code) }); toast(`QR code emailed to ${r.Email}`); loadRes(); }
        catch (err) { toast(err.message, true); }
        b.disabled = false;
      }
      if (act === "doc") {
        b.disabled = true;
        b.textContent = "Loading…";
        try {
          const d = await api("getDoc", { code: r.Code });
          const bytes = Uint8Array.from(atob(d.data), ch => ch.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([bytes], { type: d.mime }));
          $("#docView").innerHTML = d.mime === "application/pdf"
            ? `<iframe src="${url}" title="ID document"></iframe><a class="link small" href="${url}" target="_blank" rel="noopener">Open in a new tab</a>`
            : `<a href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="ID document of ${esc(r["Full name"])}"></a>`;
          b.remove();
        } catch (err) { toast(err.message, true); b.disabled = false; b.textContent = "Show ID document"; }
      }
    }));
    if (!$("#resModal").open) $("#resModal").showModal();
  }
  $("#resModal").addEventListener("close", () => { $$("#docView img, #docView iframe").forEach(el => URL.revokeObjectURL(el.src)); });

  function printQr(r) {
    const w = open("", "_blank", "width=420,height=640");
    if (!w) { toast("Allow pop-ups to print.", true); return; }
    w.document.write(`<!doctype html><title>${esc(r.Code)}</title>
      <body style="font-family:Arial,sans-serif;text-align:center;padding:24px;color:#1b1b1b">
      <div style="background:#8a0303;color:#fff;padding:12px;font-weight:bold;font-size:20px">Selam Village · ሰላም ቪሌጅ</div>
      <h2 style="margin:18px 0 4px">${esc(r["Full name"])}</h2>
      <p style="margin:0">${esc(r["Check in"])} → ${esc(r["Check out"])}${r["Room number"] ? " · Room " + esc(r["Room number"]) : ""}</p>
      <img src="${qrDataUrl(r.Code, 10)}" width="260" height="260" style="margin:16px auto;display:block">
      <b style="font-size:24px;letter-spacing:3px">${esc(r.Code)}</b>
      <p style="color:#666;font-size:13px">Show this code at reception · ይህንን ኮድ ለእንግዳ መቀበያ ያሳዩ</p>
      <script>onload = () => { print(); }<\/script></body>`);
    w.document.close();
  }

  /* ---------- New / edit reservation form ---------- */
  let editing = null;
  const resForm = $("#resForm");
  $("#newResBtn").addEventListener("click", () => openResForm(null));

  function openResForm(r) {
    editing = r;
    resForm.reset();
    $("#formMsg").textContent = "";
    $("#formTitle").textContent = r ? `Edit ${r["Full name"]} (${r.Code})` : "New reservation";
    $("#docLabel").textContent = r ? (r.hasDoc ? "Replace the ID document (optional)" : "ID document (photo or PDF) *") : "ID document (photo or PDF) *";
    $("#formSubmit").textContent = r ? "Save changes" : "Create & confirm";
    if (r) [...resForm.elements].forEach(el => {
      if (!el.name || el.type === "file" || r[el.name] == null) return;
      if (el.name === "Stay type") { el.value = pkgName(r); return; }
      if (el.tagName === "SELECT" && r[el.name] && ![...el.options].some(o => o.value === r[el.name])) el.add(new Option(r[el.name]));
      el.value = r[el.name];
    });
    else { resForm.elements["Check in"].value = todayIso(); }
    priceTouched = !!(r && r.Price);
    formChanged();
    $("#formModal").showModal();
    resForm.elements["Full name"].focus();
  }

  // The day package hides check-out; price and the free room numbers follow the package and dates
  let priceTouched = false, freeSeq = 0;
  function formChanged() {
    const el = resForm.elements;
    const day = /day/i.test(el["Stay type"].value);
    $$("#resForm .night-only").forEach(x => { x.hidden = day; });
    el["Check out"].required = !day;
    $("#ciLabel").textContent = day ? "Date *" : "Check in *";
    if (day) el["Check out"].value = el["Check in"].value;
    const s = roomInfo && roomInfo.settings;
    const type = "room";
    const rooms = Math.max(1, +el.Rooms.value || 1);
    const n = Math.max(0, Math.round((new Date(el["Check out"].value) - new Date(el["Check in"].value)) / 864e5));
    if (s) {
      const p = s.prices[type] || { day: 0, night: 0 };
      const price = day ? p.day * rooms : p.night * n * rooms;
      $("#priceHint").textContent = price ? `List price: ETB ${fmt(price)}` : "No price set (Room settings)";
      if (!priceTouched) el.Price.value = price || "";
    }
    const ci = el["Check in"].value, co = day ? ci : el["Check out"].value;
    if (!ci || !co) return;
    const my = ++freeSeq;
    api("freeRooms", { type, stay: day ? "day" : "night", ci, co, exclude: editing ? editing.Code : "" }).then(d => {
      if (my !== freeSeq) return;
      $("#freeRooms").innerHTML = d.rooms.map(no => `<option value="${esc(no)}">`).join("");
      $("#freeHint").textContent = d.rooms.length ? `Free: ${d.rooms.join(", ")}` : "No room is free for these dates.";
    }).catch(() => {});
  }
  ["Stay type", "Check in", "Check out", "Rooms"].forEach(n => resForm.elements[n].addEventListener("change", formChanged));
  resForm.elements.Price.addEventListener("input", () => { priceTouched = true; });

  // Photos are shrunk to max 2000 px JPEG; PDFs are sent as they are (max 5 MB)
  async function readDoc(file) {
    const b64 = blob => new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); });
    if (file.type === "application/pdf") {
      if (file.size > 5 * 1024 * 1024) throw new Error(ERRORS.DOC_TOO_LARGE);
      return { name: file.name, mime: file.type, data: await b64(file) };
    }
    if (!/^image\//.test(file.type)) throw new Error(ERRORS.DOC_REQUIRED);
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("This photo can't be opened. Please use JPG or PNG.")); i.src = url; });
      const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return { name: file.name, mime: "image/jpeg", data: c.toDataURL("image/jpeg", 0.85).split(",")[1] };
    } finally { URL.revokeObjectURL(url); }
  }

  resForm.addEventListener("submit", async e => {
    e.preventDefault();
    const msg = $("#formMsg");
    let bad = false;
    [...resForm.elements].forEach(el => {
      if (!el.name) return;
      const wrong = (el.required && !el.value.trim()) || (el.type === "email" && el.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()));
      el.classList.toggle("invalid", wrong);
      if (wrong) bad = true;
    });
    const file = resForm.elements.doc.files[0];
    const needDoc = !editing || !editing.hasDoc;
    resForm.elements.doc.classList.toggle("invalid", needDoc && !file);
    if (bad) { msg.textContent = "Please fill in the fields marked * (and a valid email, if any)."; return; }
    if (needDoc && !file) { msg.textContent = ERRORS.DOC_REQUIRED; return; }
    const dayUse = /day/i.test(resForm.elements["Stay type"].value);
    if (dayUse) resForm.elements["Check out"].value = resForm.elements["Check in"].value;
    else if (resForm.elements["Check out"].value <= resForm.elements["Check in"].value) { msg.textContent = "Check-out must be after check-in."; return; }
    const fields = {};
    [...resForm.elements].forEach(el => { if (el.name && el.type !== "file") fields[el.name] = el.value.trim(); });
    const btn = $("#formSubmit");
    btn.disabled = true;
    msg.textContent = "Saving…";
    try {
      const doc = file ? await readDoc(file) : undefined;
      const save = force => api("saveRes", { code: editing ? editing.Code : undefined, fields, doc, force });
      let d;
      try { d = await save(false); } catch (err) {
        const m = /^NO_ROOMS:(\d+)/.exec(err.message);
        if (!m) throw err;
        if (!confirm(`${L("Free rooms for these dates:")} ${m[1]}. ${L("Save anyway (overbooking)?")}`)) { msg.textContent = L("Not saved: no free room for these dates."); return; }
        d = await save(true);
      }
      const res = d.reservation;
      replaceRes(res);
      $("#formModal").close();
      if (!editing && res.Email) {
        try { await api("sendQr", { code: res.Code, qr: qrBase64(res.Code) }); toast(`Reservation ${res.Code} confirmed. QR code emailed to the guest.`); }
        catch (err) { toast("Saved, but the email could not be sent: " + err.message, true); }
        loadRes();
      } else toast(editing ? "Changes saved." : `Reservation ${res.Code} confirmed. Print or show the QR code to the guest.`);
      openRes(res.Code);
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  /* ---------- QR scanner ---------- */
  let stream = null, scanTimer = null, detector = null;
  const CODE_RE = /SV-[A-Z0-9]{6}/;
  $("#scanBtn").addEventListener("click", startScan);
  $("#scanModal").addEventListener("close", stopScan);
  $("#scanManual").addEventListener("submit", e => {
    e.preventDefault();
    const v = e.target.elements.code.value.trim().toUpperCase().replace(/^SV(?!-)/, "SV-");
    if (v) found(CODE_RE.test(v) ? v.match(CODE_RE)[0] : v);
  });

  function loadJsQR() {
    if (window.jsQR) return Promise.resolve();
    return new Promise((ok, fail) => { const sc = document.createElement("script"); sc.src = "vendor/jsQR.js?v=1.4.0"; sc.onload = ok; sc.onerror = fail; document.head.appendChild(sc); });
  }

  async function startScan() {
    $("#scanManual").reset();
    $("#scanMsg").textContent = "Starting the camera…";
    $("#scanModal").showModal();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    } catch (_) {
      $("#scanMsg").textContent = "The camera could not be opened (allow camera access for this site). You can type the code instead.";
      return;
    }
    const video = $("#scanVideo");
    video.srcObject = stream;
    await video.play().catch(() => {});
    $("#scanMsg").textContent = "Point the camera at the QR code.";
    if ("BarcodeDetector" in window) {
      try { detector = new BarcodeDetector({ formats: ["qr_code"] }); } catch (_) { detector = null; }
    }
    if (!detector) await loadJsQR().catch(() => { $("#scanMsg").textContent = "The QR reader could not load. Type the code instead."; });
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    const tick = async () => {
      if (!stream) return;
      if (video.readyState >= 2) {
        let text = null;
        try {
          if (detector) { const codes = await detector.detect(video); text = codes[0] && codes[0].rawValue; }
          else if (window.jsQR) {
            const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * w / video.videoWidth);
            canvas.width = w; canvas.height = h;
            ctx.drawImage(video, 0, 0, w, h);
            const res = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
            text = res && res.data;
          }
        } catch (_) {}
        if (text) {
          const m = String(text).toUpperCase().match(CODE_RE);
          if (m) { found(m[0]); return; }
          $("#scanMsg").textContent = "That QR code is not a Selam Village booking.";
        }
      }
      scanTimer = setTimeout(tick, 200);
    };
    tick();
  }

  function stopScan() {
    clearTimeout(scanTimer);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
  }

  async function found(code) {
    stopScan();
    $("#scanModal").close();
    if (!reservations.some(r => r.Code === code)) await loadRes();
    openView("rooms");
    openRes(code);
  }

  /* ================= Room settings (owner) ================= */
  const settingsForm = $("#settingsForm");
  const roomRow = r => `<tr>
      <td><input name="no" value="${esc(r.no)}" size="4" required></td>
      <td class="c"><input type="checkbox" name="inService"${r.oos ? "" : " checked"}></td>
      <td><input type="date" name="oosFrom" value="${esc(r.oosFrom)}"></td>
      <td><input type="date" name="oosTo" value="${esc(r.oosTo)}"></td>
      <td><input name="note" value="${esc(r.note)}" placeholder="e.g. new paint"></td>
      <td><button type="button" class="icon" data-del title="Remove this room">✕</button></td></tr>`;
  const bindRoomRows = () => $$("#roomRows [data-del]").forEach(b => { b.onclick = () => b.closest("tr").remove(); });
  $("#roomSettingsBtn").addEventListener("click", () => {
    if (!roomInfo) return;
    const s = roomInfo.settings;
    const p = (s.prices && s.prices.room) || { day: 0, night: 0 };
    $("#priceRows").innerHTML = `<tr><td><input type="number" min="0" name="room-day" value="${p.day || ""}" placeholder="0"></td>
      <td><input type="number" min="0" name="room-night" value="${p.night || ""}" placeholder="0"></td></tr>`;
    $("#roomRows").innerHTML = s.rooms.map(roomRow).join("");
    bindRoomRows();
    ["dayHours", "checkIn", "checkOut", "holdMinutes"].forEach(k => { settingsForm.elements[k].value = s[k]; });
    const tb = roomInfo.telebirr || {};
    $("#tbStatus").textContent = L(tb.mode === "live" ? "telebirr is on: guests can pay online and their room is confirmed once telebirr confirms the payment." : "telebirr is off: guests pay at the hotel. Switch it on in Settings.");
    $("#settingsMsg").textContent = "";
    $("#settingsModal").showModal();
  });
  $("#addRoomRow").addEventListener("click", () => {
    const nums = $$("#roomRows [name=no]").map(i => +i.value).filter(n => n > 0);
    $("#roomRows").insertAdjacentHTML("beforeend", roomRow({ no: String((nums.length ? Math.max(...nums) : 0) + 1), type: "room", oos: false, oosFrom: "", oosTo: "", note: "" }));
    bindRoomRows();
  });
  settingsForm.addEventListener("submit", async e => {
    e.preventDefault();
    const el = settingsForm.elements;
    const rooms = $$("#roomRows tr").map(tr => {
      const v = n => tr.querySelector(`[name=${n}]`);
      return { no: v("no").value.trim(), type: "room", oos: !v("inService").checked, oosFrom: v("oosFrom").value, oosTo: v("oosTo").value, note: v("note").value };
    });
    const prices = {};
    prices.room = { day: +el["room-day"].value || 0, night: +el["room-night"].value || 0 };
    try {
      const d = await api("saveRoomSettings", { rooms, prices, dayHours: el.dayHours.value, checkIn: el.checkIn.value, checkOut: el.checkOut.value, holdMinutes: el.holdMinutes.value });
      roomInfo = { settings: d.settings, calendar: d.calendar, telebirr: d.telebirr };
      renderCalendar();
      $("#settingsModal").close();
      toast("Room settings saved. The website shows them now.");
    } catch (err) { $("#settingsMsg").textContent = err.message; }
  });

  /* ================= Staff accounts (owner) ================= */
  let staff = [], staffEditing = null;
  async function loadStaff() {
    $("#staffList").innerHTML = `<p class="none">Loading…</p>`;
    try { staff = (await api("listStaff")).staff || []; } catch (err) { $("#staffList").innerHTML = `<p class="none error">${esc(err.message)}</p>`; return; }
    renderStaff();
  }
  function renderStaff() {
    $("#staffList").innerHTML = `<table><thead><tr><th>Name</th><th>User name</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>
      <tr><td>Owner</td><td>owner</td><td>Owner</td><td>Active</td><td class="none">Password: ADMIN_PASSWORD in the Apps Script</td></tr>
      ${staff.map(s => `<tr${s.active ? "" : ' class="off"'}><td>${esc(s.name)}</td><td>${esc(s.user)}</td><td>${esc(L(ROLE_NAMES[s.role] || s.role))}</td>
        <td>${s.active ? "Active" : "Blocked"}</td><td><button type="button" class="link" data-user="${esc(s.user)}">Edit</button></td></tr>`).join("")}
      </tbody></table>${staff.length ? "" : `<p class="none">No staff accounts yet. Press “+ Add a staff member”.</p>`}`;
    $$("#staffList [data-user]").forEach(b => b.addEventListener("click", () => openStaff(staff.find(s => s.user === b.dataset.user))));
  }
  const staffForm = $("#staffForm");
  $("#addStaffBtn").addEventListener("click", () => openStaff(null));
  function openStaff(s) {
    staffEditing = s;
    staffForm.reset();
    $("#staffMsg").textContent = "";
    $("#staffTitle").textContent = s ? `${L("Edit")}: ${s.name}` : L("Add a staff member");
    $("#pwLabel").textContent = L(s ? "New password (leave empty to keep the current one)" : "Password (at least 8 characters)");
    staffForm.elements.user.readOnly = !!s;
    if (s) { staffForm.elements.name.value = s.name; staffForm.elements.user.value = s.user; staffForm.elements.role.value = s.role; staffForm.elements.active.checked = s.active; }
    $("#staffModal").showModal();
  }
  staffForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = staffForm.elements;
    try {
      const d = await api("saveStaff", { isNew: !staffEditing, user: f.user.value, name: f.name.value, role: f.role.value, password: f.password.value, active: f.active.checked });
      staff = d.staff;
      renderStaff();
      $("#staffModal").close();
      toast(staffEditing ? "Saved." : `Account created. ${f.name.value} can now sign in as “${f.user.value.trim().toLowerCase()}”.`);
    } catch (err) {
      $("#staffMsg").textContent = err.message;
    }
  });

  /* ================= Translate what customers wrote (Amharic ⇄ English) ================= */
  // Fields marked data-tr inside a card are translated into the language of this admin page (Google Translate, in the Apps Script)
  const trButton = () => `<button type="button" class="link small tr-btn" data-tr-btn>Translate to English</button>`; // shown in Amharic as "ወደ አማርኛ ተርጉም"
  function bindTranslate(root) {
    root.querySelectorAll("[data-tr-btn]").forEach(btn => btn.addEventListener("click", async () => {
      const card = btn.closest("article, .modal-body, #resBody") || root;
      const els = [...card.querySelectorAll("[data-tr]")].filter(el => el.textContent.trim());
      if (btn.dataset.done) { // back to the original
        els.forEach(el => { if (el.dataset.orig != null) el.textContent = el.dataset.orig; el.classList.remove("translated"); });
        delete btn.dataset.done;
        btn.textContent = "Translate to English";
        return;
      }
      btn.disabled = true;
      btn.textContent = "Translating…";
      try {
        const d = await api("translate", { target: I18N.lang(), texts: els.map(el => el.dataset.orig ?? el.textContent) });
        els.forEach((el, i) => { if (el.dataset.orig == null) el.dataset.orig = el.textContent; el.textContent = d.texts[i]; el.classList.add("translated"); });
        btn.dataset.done = "1";
        btn.textContent = "Show original";
      } catch (err) { toast(err.message, true); btn.textContent = "Translate to English"; }
      btn.disabled = false;
    }));
  }

  /* ================= Kitchen: online food orders ================= */
  let food = { orders: [], dishes: [], settings: {} }, foodTimer, foodSeen = null, audio;
  const FOOD_FLOW = {
    New: [["Preparing", "Start cooking", "btn"], ["Rejected", "Reject", "link danger"]],
    Preparing: [["Ready", "Ready", "btn"]],
    Ready: [["Completed", "Handed over", "btn"]],
    "Out for delivery": [["Completed", "Delivered", "btn"]],
  };
  let foodLoadedAt = Date.now();
  const ago = o => { // minutes from the server (no time-zone trouble), plus the time since the list was loaded
    const m = Math.max(0, (+o.ageMin || 0) + Math.round((Date.now() - foodLoadedAt) / 60000));
    return m < 1 ? L("just now") : m < 60 ? `${m} ${L("min ago")}` : `${Math.floor(m / 60)} h ${m % 60} ${L("min ago")}`;
  };
  function beep() {
    if (!$("#soundOn").checked) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25, 0.5].forEach(t => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
        g.gain.setValueAtTime(0.25, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.2);
        o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.22);
      });
    } catch (_) {}
  }
  addEventListener("click", () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (_) {} }, { once: true });

  async function loadFood(quiet) {
    if (!session) return;
    if (!quiet) $("#kboard").innerHTML = `<p class="none">${L("Loading…")}</p>`;
    try {
      food = await api("listFood");
      foodLoadedAt = Date.now();
    } catch (err) {
      if (!quiet) $("#kboard").innerHTML = `<p class="none error">${esc(err.message)}</p>`;
      $("#kitchenLive").textContent = L("Not updated: check the internet");
      $("#kitchenLive").classList.add("bad");
      return;
    }
    const fresh = food.orders.filter(o => o.Status === "New").map(o => o.Code);
    if (foodSeen && fresh.some(c => !foodSeen.has(c))) {
      beep();
      toast(L("New food order!"));
    }
    foodSeen = new Set([...(foodSeen || []), ...fresh]);
    $("#foodBadge").hidden = !fresh.length;
    $("#foodBadge").textContent = fresh.length;
    $("#kitchenLive").classList.remove("bad");
    $("#kitchenLive").textContent = `${L("Updated")} ${new Date().toTimeString().slice(0, 5)}`;
    if (!$(".view[data-view=kitchen]").hidden && !$("#kboard").contains(document.activeElement)) renderFood();
  }

  function foodCard(o) {
    const lines = o.items.map(l => `<li translate="no"><b>${esc(l.qty)}×</b> ${esc(l.en || l.am)}${l.am && l.en ? ` <span class="am">${esc(l.am)}</span>` : ""}</li>`).join("");
    const where = o.Type === "Delivery" ? L("Delivery") : o.Type === "Dine-in" ? `${L("Table")} ${esc(o.Table)}` : L("Pickup");
    const paid = +o.Paid > 0;
    const pay = o.Payment === "telebirr" ? (paid ? `<span class="ok">${L("Paid with telebirr")}</span>` : `<span class="bad">telebirr</span>`)
      : `<span class="${paid ? "ok" : "due"}">${esc(L(o.Payment))}${paid ? " ✓" : ""}</span>`;
    const acts = (FOOD_FLOW[o.Status] || []).map(([st, label, cls]) => {
      if (o.Status === "Ready" && o.Type === "Delivery") [st, label] = ["Out for delivery", "Sent out"];
      return `<button type="button" class="${cls}" data-fst="${st}">${L(label)}</button>`;
    }).join("");
    const cancel = isOwner() && ["Preparing", "Ready", "Out for delivery"].includes(o.Status) ? `<button type="button" class="link danger" data-fst="Cancelled">${L("Cancel order")}</button>` : "";
    return `<article class="kcard k-${esc(o.Status.toLowerCase().replace(/ /g, "-"))}" data-code="${esc(o.Code)}">
      <header><b class="kcode">${esc(o.Code.slice(3))}</b><span class="ktype k-${esc(o.Type.toLowerCase())}">${where}</span><time title="${esc(o.Received)}">${ago(o)}</time></header>
      <ul class="kitems">${lines}</ul>
      ${o.Notes ? `<p class="knotes">📝 <span data-tr>${esc(o.Notes)}</span></p>` : ""}
      <p class="kwho"><span translate="no">${esc(o.Name)}</span> · <a href="tel:${esc(String(o.Phone).replace(/[^\d+]/g, ""))}">${esc(o.Phone)}</a>${o.Address ? `<br><span data-tr>${esc(o.Address)}</span>` : ""}</p>
      <p class="kpay"><b>ETB ${fmt(o.Total)}</b> · ${pay}${o.Language === "Amharic" ? ` · <span class="lang-tag">አማ</span>` : ""}</p>
      ${o.Notes || o.Address ? trButton() : ""}
      <div class="kact">${acts}${cancel}</div>
    </article>`;
  }

  // Fasting dates (special occasions) in the ordering settings
  let veganDates = [];
  function paintVeganDates() {
    $("#veganList").innerHTML = veganDates.sort((a, b) => a.date.localeCompare(b.date)).map((d, i) =>
      `<li><span translate="no">${esc(d.date)}</span>${d.name ? ` · <span translate="no">${esc(d.name)}</span>` : ""} <button type="button" class="icon" data-i="${i}" aria-label="Remove">✕</button></li>`).join("")
      || `<li class="none">${L("No special dates.")}</li>`;
    $$("#veganList [data-i]").forEach(b => b.addEventListener("click", () => { veganDates.splice(Number(b.dataset.i), 1); paintVeganDates(); }));
  }
  $("#veganAdd").addEventListener("click", () => {
    const date = $("#veganDate").value;
    if (!date) { $("#veganDate").focus(); return; }
    if (!veganDates.some(d => d.date === date)) veganDates.push({ date, name: $("#veganName").value.trim() });
    $("#veganDate").value = ""; $("#veganName").value = "";
    paintVeganDates();
  });

  function renderFood() {
    const s = food.settings || {};
    $("#kitchenClosed").hidden = !!s.open;
    const now = food.now || {};
    $("#kitchenToday").textContent = !s.open ? "" : [
      now.veganOnly ? L("Fasting day: online orders are vegan only today.") : "",
      now.until ? (now.inHours ? `${L("Online orders until")} ${now.until}.` : `${L("Online orders are closed for now. Last orders at")} ${now.until}.`) : "",
    ].filter(Boolean).join(" ");
    const open = food.orders.filter(o => FOOD_FLOW[o.Status]).sort((a, b) => String(a.Received).localeCompare(String(b.Received)));
    const cols = [["New", L("New orders"), ["New"]], ["Preparing", L("Cooking"), ["Preparing"]], ["Ready", L("Ready / on the way"), ["Ready", "Out for delivery"]]];
    $("#kboard").innerHTML = cols.map(([key, title, sts]) => {
      const list = open.filter(o => sts.includes(o.Status));
      return `<section class="kcol kcol-${key.toLowerCase()}"><h3>${title} <span class="n">${list.length}</span></h3>
        ${list.map(foodCard).join("") || `<p class="none">${L("Nothing here.")}</p>`}</section>`;
    }).join("");
    const done = food.orders.filter(o => !FOOD_FLOW[o.Status]);
    $("#doneCount").textContent = `(${done.length})`;
    $("#kdone").innerHTML = done.length ? `<div class="table-wrap"><table><thead><tr><th>${L("Order")}</th><th>${L("Time")}</th><th>${L("Name")}</th><th>${L("Dishes")}</th><th>ETB</th><th>${L("Status")}</th><th></th></tr></thead><tbody>` +
      done.map(o => `<tr><td><b>${esc(o.Code)}</b></td><td>${esc(String(o.Received).slice(11))}</td><td translate="no">${esc(o.Name)}</td>
        <td>${o.items.map(l => `${esc(l.qty)}× ${esc(l.en || l.am)}`).join(", ")}</td><td>${fmt(o.Total)}</td><td><span class="pill ${o.Status === "Completed" ? "st-checked-out" : "st-cancelled"}">${esc(L(o.Status))}</span></td>
        <td>${isOwner() && o.Status === "Completed" ? `<button type="button" class="link danger small" data-code="${esc(o.Code)}" data-fst="Cancelled">${L("Cancel order")}</button>` : ""}</td></tr>`).join("") + `</tbody></table></div>` : `<p class="none">${L("Nothing yet today.")}</p>`;
    bindTranslate($("#kboard"));
    $$("#kboard [data-fst], #kdone [data-fst]").forEach(b => b.addEventListener("click", async () => {
      const code = b.dataset.code || b.closest("[data-code]").dataset.code, status = b.dataset.fst;
      let reason = "";
      if (status === "Rejected") {
        reason = prompt(L("Why can't the kitchen make this order? (The customer is told it was cancelled.)"), "");
        if (reason === null) return;
      }
      if (status === "Cancelled" && !confirm(L("Cancel this order? If it was paid with telebirr, refund the customer."))) return;
      b.disabled = true;
      try {
        const d = await api("setFoodStatus", { code, status, reason });
        food.orders = food.orders.map(o => (o.Code === code ? d.order : o));
        renderFood();
        loadFood(true);
      } catch (err) { toast(err.message, true); b.disabled = false; }
    }));
  }
  // keep the "x min ago" fresh
  setInterval(() => { if (session && !$(".view[data-view=kitchen]").hidden && !$("#kboard").contains(document.activeElement)) renderFood(); }, 60000);

  // Sold out today
  function renderSoldOut() {
    const byCat = {};
    food.dishes.forEach(d => { (byCat[d.cat] = byCat[d.cat] || []).push(d); });
    $("#soldList").innerHTML = food.dishes.length ? Object.keys(CATS).filter(c => byCat[c]).map(c => `<h3>${esc(L(CATS[c]))}</h3>` +
      byCat[c].map(d => `<label class="check sold${d.soldOut ? " on" : ""}"><input type="checkbox" data-id="${esc(d.id)}"${d.soldOut ? " checked" : ""}> ${esc(d.en || d.am)}${d.am && d.en ? ` <span class="am">${esc(d.am)}</span>` : ""}</label>`).join("")).join("")
      : `<p class="none">${L("No dishes can be ordered online yet. The owner sets prices in Menu & photos.")}</p>`;
    $$("#soldList input").forEach(cb => cb.addEventListener("change", async () => {
      cb.disabled = true;
      try {
        const d = await api("setSoldOut", { id: cb.dataset.id, soldOut: cb.checked });
        food.dishes = d.dishes;
        renderSoldOut();
      } catch (err) { toast(err.message, true); cb.checked = !cb.checked; cb.disabled = false; }
    }));
  }
  $("#soldOutBtn").addEventListener("click", () => { renderSoldOut(); $("#soldOutModal").showModal(); });

  // Ordering settings (owner)
  const fsForm = $("#foodSettingsForm");
  $("#foodSettingsBtn").addEventListener("click", () => {
    const s = food.settings || {};
    ["open", "pickup", "delivery", "dineIn", "cash"].forEach(k => { fsForm.elements[k].checked = !!s[k]; });
    fsForm.elements.from.value = s.from || ""; fsForm.elements.until.value = s.until || "";
    $$("#veganDays input").forEach(cb => { cb.checked = (s.veganDays || []).includes(Number(cb.value)); });
    const today = new Date().toISOString().slice(0, 10);
    veganDates = (s.veganDates || []).filter(d => d.date >= today);
    paintVeganDates();
    ["deliveryFee", "minOrder", "prepMinutes", "deliveryArea"].forEach(k => { fsForm.elements[k].value = s[k] ?? ""; });
    $("#foodTbStatus").textContent = L(s.payOnline ? "telebirr is connected: customers can pay online." : "telebirr is not connected yet: customers pay when they get the food.");
    $("#foodSettingsMsg").textContent = "";
    $("#foodSettingsModal").showModal();
  });
  fsForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = fsForm.elements, data = {};
    ["open", "pickup", "delivery", "dineIn", "cash"].forEach(k => { data[k] = f[k].checked; });
    ["deliveryFee", "minOrder", "prepMinutes", "deliveryArea"].forEach(k => { data[k] = f[k].value; });
    data.from = f.from.value; data.until = f.until.value;
    data.veganDays = $$("#veganDays input:checked").map(cb => Number(cb.value));
    data.veganDates = veganDates;
    if (!data.cash && !food.settings.payOnline) { $("#foodSettingsMsg").textContent = L("telebirr is not connected, so customers must be able to pay when they get the food."); return; }
    try {
      const d = await api("saveFoodSettings", data);
      food.settings = d.settings;
      $("#foodSettingsModal").close();
      renderFood();
      toast(L(d.settings.open ? "Saved. Customers can order online now." : "Saved. Online ordering is off."));
    } catch (err) { $("#foodSettingsMsg").textContent = err.message; }
  });

  // Language switch (English / Amharic) for this device
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => {
    I18N.setLang(b.dataset.lang);
    $$(".lang-switch button").forEach(x => x.classList.toggle("active", x.dataset.lang === I18N.lang()));
    if (dash) drawCharts();
  }));
  $$(".lang-switch button").forEach(x => x.classList.toggle("active", x.dataset.lang === I18N.lang()));

  /* ================= Settings (owner): online payment and online orders on/off, telebirr keys ================= */
  let pay = null, foodSet = null, shown = null;
  const tbForm = $("#tbForm");
  function renderPayment() {
    if (!pay) return;
    const on = pay.enabled;
    $("#payCard").classList.toggle("on", on);
    $("#payState").textContent = L(on ? (pay.env === "production" ? "On: customers can pay with telebirr (live payments)." : "On, with the telebirr TEST system: no real money moves.")
      : pay.ready ? "Off: customers pay at the hotel or when they get their food." : "Off. Enter the telebirr details below first.");
    $("#payToggle").textContent = L(on ? "Turn off" : "Turn on");
    $("#payToggle").disabled = !on && !pay.ready;
    if (shown) {
      [["rooms", "#roomPriceCard", "#roomPriceState", "On: guests see the package prices and the total. Online payment is possible.", "Hidden: guests see free rooms but no prices, and pay at the hotel. Your prices stay saved."],
        ["menu", "#menuPriceCard", "#menuPriceState", "On: the menu page shows the dish prices.", "Hidden: the menu shows no prices, and online food ordering is paused. Your prices stay saved."]].forEach(([k, card, state, onText, offText]) => {
        $(card).classList.toggle("on", shown[k]);
        $(state).textContent = L(shown[k] ? onText : offText);
        const b = $(`[data-prices=${k}]`);
        b.textContent = L(shown[k] ? "Hide" : "Show");
        b.disabled = false;
      });
    }
    const fo = foodSet && foodSet.open;
    $("#foodCard").classList.toggle("on", !!fo);
    $("#foodState").textContent = L(fo && shown && !shown.menu ? "Paused while menu prices are hidden." : fo ? "On: customers can order food on the menu page." : "Off: the menu page shows the dishes only, with no ordering.");
    $("#foodToggle").textContent = L(fo ? "Turn off" : "Turn on");
    $("#foodToggle").disabled = !foodSet;
    const f = tbForm.elements;
    if (!tbForm.contains(document.activeElement)) {
      f.env.value = pay.env;
      ["fabricAppId", "merchantAppId", "merchantCode"].forEach(k => { f[k].value = pay[k] || ""; });
      f.appSecret.value = ""; f.privateKey.value = "";
    }
    $("#secretHint").textContent = L(pay.hasSecret ? "Saved. Leave empty to keep it." : "Not entered yet.");
    $("#keyHint").textContent = L(pay.hasKey ? "Saved. Leave empty to keep it." : "Not entered yet.");
    $("#notifyUrl").value = pay.notifyUrl;
    $("#tbLast").textContent = pay.lastTest ? `${L("Last test:")} ${pay.lastTest}` : "";
  }
  async function loadPayment() {
    try {
      const d = await api("getPayment");
      pay = d.payment; foodSet = d.food; shown = d.prices;
      renderPayment();
    } catch (err) { $("#payState").textContent = err.message; }
  }
  $("#payToggle").addEventListener("click", async () => {
    const on = !pay.enabled;
    if (on && pay.env === "production" && !confirm(L("Turn on LIVE telebirr payments? Customers will pay real money."))) return;
    if (!on && !confirm(L("Turn off telebirr? Customers will pay at the hotel or when they get their food."))) return;
    const b = $("#payToggle");
    b.disabled = true; b.textContent = L(on ? "Checking the connection…" : "Turning off…");
    try {
      pay = (await api("setPaymentOn", { on })).payment;
      toast(L(on ? "telebirr is on." : "telebirr is off."));
    } catch (err) { toast(err.message, true); }
    renderPayment();
  });
  $$("[data-prices]").forEach(b => b.addEventListener("click", async () => {
    const which = b.dataset.prices, on = !shown[which];
    b.disabled = true;
    try {
      shown = (await api("setPricesShown", { which, on })).prices;
      toast(L(on ? "Prices are shown on the website again." : "Prices are hidden on the website."));
    } catch (err) { toast(err.message, true); }
    renderPayment();
  }));
  $("#foodToggle").addEventListener("click", async () => {
    const open = !foodSet.open;
    if (open && !food.dishes.length) await loadFood(true);
    if (open && !food.dishes.length && !confirm(L("No dish has a price and \"Can be ordered online\" yet (Menu & photos). Turn on anyway?"))) return;
    const b = $("#foodToggle");
    b.disabled = true;
    try {
      foodSet = (await api("saveFoodSettings", Object.assign({}, foodSet, { open }))).settings;
      food.settings = foodSet;
      toast(L(open ? "Saved. Customers can order online now." : "Saved. Online ordering is off."));
    } catch (err) { toast(err.message, true); }
    renderPayment();
  });
  $("#foodMore").addEventListener("click", async () => {
    if (!food.settings || !Object.keys(food.settings).length) await loadFood(true);
    $("#foodSettingsBtn").click();
  });
  $("#foodSettingsModal").addEventListener("close", () => { if (!$(".view[data-view=settings]").hidden) loadPayment(); });
  tbForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = tbForm.elements;
    $("#tbMsg").textContent = "";
    const data = { env: f.env.value, fabricAppId: f.fabricAppId.value, merchantAppId: f.merchantAppId.value, merchantCode: f.merchantCode.value,
      appSecret: f.appSecret.value, privateKey: f.privateKey.value };
    try {
      document.activeElement.blur();
      pay = (await api("savePayment", data)).payment;
      renderPayment();
      toast(L(pay.ready ? "Saved. Now press “Test the connection”." : "Saved. Some details are still missing."));
    } catch (err) { $("#tbMsg").textContent = err.message; }
  });
  $("#tbTest").addEventListener("click", async () => {
    const b = $("#tbTest");
    b.disabled = true;
    $("#tbMsg").textContent = "";
    try {
      pay = (await api("testPayment")).payment;
      toast(L("telebirr answered: the connection works."));
    } catch (err) { $("#tbMsg").textContent = err.message; await loadPayment(); }
    renderPayment();
    b.disabled = false;
  });

  /* ================= Start ================= */
  if (!URL_) $("#loginMsg").textContent = "Not connected yet: put the Google Apps Script web-app URL in config.js (see google-sheet/SETUP.md).";
  if (session && session.token) showApp();
})();
