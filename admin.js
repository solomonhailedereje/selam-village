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
    NO_PASSWORD: "No admin password has been set yet. In the Apps Script open Project Settings → Script properties and add ADMIN_PASSWORD (see google-sheet/SETUP.md).",
    WRONG_PASSWORD: "Wrong user name or password.",
    REFUSE_REASON: "Tick at least one reason, or write one.", REFUSE_NOT_PENDING: "Only a booking still waiting for approval can be refused here. Reload the page.",
    JOIN_SAME: "These tables are already one table.",
    SPLIT_EMPTY: "Choose what this guest pays.",
    CUST_NAME: "Write the customer's name.",
    BULK_DATE: "Choose the delivery day (today or later).", BULK_EDIT_PAID: "This order is already paid: it cannot be changed.",
    BULK_EDIT_DELIVERED: "This order has already been delivered.", BULK_EDIT_EMPTY: "Keep at least one item (or cancel the order).", BULK_WEIGHT: "Write the total weight in kg.", BULK_DISPATCHED: "This order has already gone out.",
    PO_SUPPLIER: "Write the supplier's name.", PO_EMPTY: "Add at least one item to the order.", PO_CLOSED: "This order is already closed.",
    COUNTER_WAITER: "Choose the waiter who looks after this order.",
    MOVE_CLOSED: "This order is already paid or cancelled.",
    COUNTER_BUTCHER_ONLY: "Only butcher dishes can be ordered at the butcher counter.",
    MEAT_ANIMAL: "Choose ox, goat or lamb.", MEAT_COUNT: "Write how many animals.", MEAT_PRICE: "Write the price of one animal.",
    BULK_CUSTOMER: "Write the customer's name.", BULK_PRODUCT: "Choose a product.", BULK_NOT_UNPAID: "This order is already paid or cancelled.",
    BULK_CANCEL: "Only the cashier who made the sale can cancel it, within 30 minutes. Ask the admin.",
    JOIN_TELEBIRR: "A telebirr payment is waiting on that table. Wait until it is paid, then join the tables.",
    LOCKED: "Too many wrong passwords. Please wait 15 minutes and try again.",
    SESSION_EXPIRED: "You have been signed out. Please sign in again.",
    OWNER_ONLY: "Only an admin account can do this.",
    NOT_ALLOWED: "Your account can't do this. Ask the admin.",
    ROLE_OFF: "The admin has switched off the screens for your role. Ask the admin if you need them.", BAD_ROLE: "Unknown role.",
    OWNER_CANCEL: "Only the admin can cancel after a booking or order has been confirmed. Ask the admin.",
    DOC_REQUIRED: "Please attach the guest's ID document (a photo or a PDF).",
    TOO_MANY_GUESTS: "At most 2 guests can stay in one room. Add a room.",
    DOC_TOO_LARGE: "The ID document is too large. Use a photo, or a PDF under 5 MB.",
    TABLE_REQUIRED: "Enter the table number first.",
    EMPTY: "Nothing to send: add at least one dish.",
    WAITER_CANCEL: "This order can no longer be cancelled: the kitchen or the bar already pressed Ready, or it is older than 10 minutes. Ask the admin.",
    ALREADY_PAID: "This order has already been paid, so it can't be cancelled. Ask the admin.",
    CANCELLED: "This order was cancelled.",
    MANAGER_ROLES: "The general manager can give and change only the team roles (not admin, owner or general manager).",
    TELEBIRR_OFF: "telebirr is not connected yet. The admin switches it on in Settings.",
    NOTHING_DUE: "Nothing left to pay on this table.",
    PAY_FAILED: "telebirr did not answer. Try again, or take cash.",
    LEAVE_DATES: "Choose the first and the last day (the last day can't be before the first).",
    OFFER_BY: "Write who offers it.",
    OFFER_TO: "Write the name of the person it is offered to.",
    BREAK_QTY: "The quantity must be more than 0.",
    SALARY_NEEDED: "Write the monthly salary (ETB).",
    PRICE_NEEDED: "Write the price paid for one unit, on every row.",
    EXPENSE_AMOUNT: "Write the amount.",
    EXPENSE_CAT: "Choose what the expense is for.",
    BREAK_ITEM: "Choose what was broken first.",
    WRONG_DEPT: "This item belongs to the other department.",
    DISH_CAT: "Choose the category.",
    STAFF_SELF: "You can't do this to your own account.",
    STAFF_STATE: "This account is in the archive or waiting for approval.",
    PENDING_APPROVAL: "Your registration is waiting for the general manager's approval.",
    REG_USER: "User name: 2 to 30 letters or digits, no spaces.",
    REG_NAME: "Write your full name.",
    REG_PASSWORD: "The password must be at least 8 characters.",
    REG_TAKEN: "That user name is already taken. Choose another one.",
    EMAIL_BAD: "Write a valid email address.",
    EMAIL_TAKEN: "This email address is already used by another account.",
    RESET_EXPIRED: "This link has expired or was already used. Ask for a new one.",
    FORGOT_EMPTY: "Write your user name or your email address.",
    TOO_MANY: "Too many tries. Please wait a while.",
    ROLE_NAME: "Write the name of the role.",
    ROLE_BASE: "Choose what the role works like.",
    ROLE_SAME: "There is already a role with this name.",
    ROLE_UNKNOWN: "This role no longer exists.",
    ROLE_IN_USE: "Some staff still have this role. Give them another role first.",
    DISH_NAME: "Write the name of the dish.",
    DISH_PRICE: "Write the price.",
    DISH_QTY: "Write how much one serving takes.",
    DISH_STOCK: "One of the raw materials is no longer in the stock.",
    DISH_SAME: "There is already a dish with this name.",
    LAYOUT_EMPTY: "Add at least one room.",
    LAYOUT_ROOM: "Every room needs a name and a short code.",
  };
  // Errors with a detail after the colon, e.g. "UNAVAILABLE:Ox tibs"
  const ERROR_PARTS = { UNAVAILABLE: "Not available now:", TOO_MUCH: "Too much at once:", UNKNOWN_TABLE: "This table is not in the table list:",
    LEAVE_OVERLAP: "This person is already away from", LAYOUT_CODE: "Two rooms have the same code:",
    BULK_QTY: "Write how many for:", BULK_PRICE: "Write the price for:", CUST_EXISTS: "This customer is already on the list:", BULK_EARLY: "This order is for", PRICE_NEEDED_FOR: "Write the price paid for:", PO_QTY: "Write how many for:" };
  const errorText = e => { const [k, ...rest] = String(e || "").split(":"); return ERROR_PARTS[k] && rest.length ? `${L(ERROR_PARTS[k])} ${rest.join(":")}` : L(ERRORS[e] || e || "Something went wrong."); };

  // { token, name, role, user } after signing in; kept for this browser tab only
  let session = null;
  try { session = JSON.parse(sessionStorage.getItem("selam-admin") || "null"); } catch (_) {}
  // admin: everything (it was called "owner" before). owner: sees how things go, changes nothing.
  const isAdmin = () => !!session && session.role === "admin";
  const ROLE_NAMES = { admin: "Admin", owner: "Owner", inventory: "Inventory", reception: "Reception", rooms: "Rooms coordinator", kitchen: "Kitchen coordinator", butcher: "Butcher",
    waiter: "Waiter", barista: "Barista", cashier: "Cashier", meatcashier: "Butcher cashier", manager: "General manager", finance: "Finance officer" };
  const can = roles => !!session && (session.role === "admin" || roles.split(" ").includes(session.role));
  // The admin can open any role's screen exactly as that role sees it (Roles button); viewAs is that role, null = the admin's own screen
  let viewAs = null;
  const asRole = () => viewAs || (session && session.role);
  // A combined role (made by the admin, e.g. Bar + Finance): the person works in one part at a time, each exactly as that role
  const multi = () => !!session && session.role !== "admin" && (session.roles || []).length > 1;
  // Interface language (admin-i18n.js): L("English text") gives the text in the language chosen on this device
  const I18N = window.AdminI18n || { lang: () => "en", L: x => x, setLang() {} };
  const L = I18N.L;
  // The long explanations at the top of the work screens fold away, so each screen opens on the work itself
  document.querySelectorAll(".view > p.sub:not([id])").forEach(p => {
    if (p.textContent.trim().length < 90) return;
    const d = document.createElement("details");
    d.className = "help";
    d.innerHTML = '<summary>ⓘ How this works</summary>';
    p.replaceWith(d);
    d.appendChild(p);
  });

  /* ================= API ================= */
  async function api(action, extra) {
    if (!URL_) throw new Error("The website is not connected to the Google Sheet yet: put the web-app URL in config.js (see google-sheet/SETUP.md).");
    let res;
    try {
      res = await fetch(URL_, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(Object.assign({ action, token: session && session.token }, multi() ? { as: session.role } : {}, extra)),
      });
    } catch (_) {
      throw new Error("Could not reach the Google Sheet. Check the internet connection and try again.");
    }
    let data;
    try { data = await res.json(); } catch (_) { throw new Error("The Google Sheet sent an unexpected answer. Is the Apps Script deployed as a web app?"); }
    if (!data.ok) {
      if (data.error === "SESSION_EXPIRED") signOut(ERRORS.SESSION_EXPIRED);
      // the whole role was switched off while signed in: one note on the page instead of errors everywhere
      if (data.error === "ROLE_OFF" && session && !session.roleOff) { session.roleOff = true; sessionStorage.setItem("selam-admin", JSON.stringify(session)); hideOff(); }
      throw new Error(errorText(data.error));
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
      session = { token: d.token, name: d.name, role: d.role, roles: d.roles || [d.role], user: d.user, title: d.title || "", offViews: d.offViews || [], roleOff: !!d.roleOff };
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

  /* ---------- Forgot password, register, reset (before signing in) ---------- */
  const PANELS = ["loginForm", "forgotForm", "registerForm", "resetForm"];
  function showPanel(id) {
    PANELS.forEach(p => { $("#" + p).hidden = p !== id; });
    $$(`#${id} .msg`).forEach(m => { m.textContent = ""; m.classList.remove("ok"); });
    if (id === "registerForm") loadPublicRoles();
    const first = $(`#${id} input:not([type=checkbox]):not([tabindex="-1"])`);
    if (first) first.focus();
  }
  $$("#login [data-panel]").forEach(b => b.addEventListener("click", () => showPanel(b.dataset.panel)));
  const say = (el, text, good) => { el.textContent = text; el.classList.toggle("ok", !!good); };
  // Roles of the manager's own that a new employee can ask for
  let publicRolesLoaded = false;
  async function loadPublicRoles() {
    if (publicRolesLoaded) return;
    try {
      const d = await api("publicRoles");
      const sel = $("#registerForm [name=role]");
      d.roles.forEach(r => sel.add(new Option(I18N.lang() === "am" && r.am ? r.am : r.name, r.key)));
      publicRolesLoaded = true;
    } catch (_) {}
  }
  $("#forgotForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target.elements, msg = $("#forgotMsg");
    if (!f.who.value.trim()) { say(msg, L("Write your user name or your email address.")); f.who.focus(); return; }
    const b = e.target.querySelector("[type=submit]");
    b.disabled = true;
    try {
      await api("forgotPassword", { who: f.who.value.trim() });
      say(msg, L("If your account has an email address, the link is on its way. Look in your inbox (and in spam)."), true);
    } catch (err) { say(msg, err.message); }
    b.disabled = false;
  });
  $("#registerForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target.elements, msg = $("#registerMsg");
    const need = [["name", "Write your full name."], ["user", "Choose a user name."], ["email", "Write your email address."]];
    for (const [k, t] of need) if (!f[k].value.trim()) { say(msg, L(t)); f[k].focus(); return; }
    if (f.password.value.length < 8) { say(msg, L("The password must be at least 8 characters.")); f.password.focus(); return; }
    const b = e.target.querySelector("[type=submit]");
    b.disabled = true;
    try {
      await api("register", { name: f.name.value, user: f.user.value, email: f.email.value, phone: f.phone.value, password: f.password.value, website: f.website.value });
      const user = f.user.value.trim().toLowerCase();
      e.target.reset();
      showPanel("loginForm");
      loginForm.elements.user.value = user;
      say($("#loginMsg"), L("Thank you! The general manager will check your registration. You can sign in once it is approved."), true);
    } catch (err) { say(msg, err.message); }
    b.disabled = false;
  });
  // The link from the email: admin.html?reset=…
  const resetToken = new URLSearchParams(location.search).get("reset");
  if (resetToken) {
    history.replaceState(null, "", location.pathname); // the link is not kept in the history or the address bar
    showPanel("resetForm");
    api("resetPassword", { token: resetToken, check: true })
      .then(d => { $("#resetFor").textContent = `${L("For the account")} “${d.user}”.`; })
      .catch(err => { say($("#resetMsg"), err.message); $("#resetForm [type=submit]").disabled = true; });
    $("#resetForm").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target.elements, msg = $("#resetMsg");
      if (f.password.value.length < 8) { say(msg, L("The password must be at least 8 characters.")); return; }
      if (f.password.value !== f.again.value) { say(msg, L("The two passwords are not the same.")); f.again.focus(); return; }
      const b = e.target.querySelector("[type=submit]");
      b.disabled = true;
      try {
        const d = await api("resetPassword", { token: resetToken, password: f.password.value });
        e.target.reset();
        showPanel("loginForm");
        loginForm.elements.user.value = d.user;
        loginForm.elements.password.focus();
        say($("#loginMsg"), L("Your new password is saved. Sign in with it now."), true);
      } catch (err) { say(msg, err.message); b.disabled = false; }
    });
  }

  function signOut(message) {
    dispatchEvent(new CustomEvent("admin:stop"));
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
  // For admin-floor.js
  // Install as an app: the service worker makes the page installable; Android/Chrome offer the button, iPhone gets the steps
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("admin-sw.js").catch(() => {});
  (() => {
    const box = $("#installBox"), standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    if (!box || standalone) return;
    let ask = null;
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) { box.hidden = false; $("#installBtn").hidden = true; $("#installIos").hidden = false; }
    addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; box.hidden = false; });
    $("#installBtn").addEventListener("click", async () => {
      if (!ask) return;
      ask.prompt();
      const r = await ask.userChoice.catch(() => null);
      ask = null;
      if (r && r.outcome === "accepted") box.hidden = true;
    });
    addEventListener("appinstalled", () => { box.hidden = true; toast(L("Installed. Open “Selam Staff” from your home screen.")); });
  })();

  // The switch between the parts of a combined role: each part opens that role's own screens (and the server checks that part)
  const PART_ICON = { owner: "👑", manager: "🧭", finance: "💼", reception: "🛎", rooms: "🛏", kitchen: "🍳", waiter: "📝", barista: "🍹", cashier: "💵", butcher: "🥩", meatcashier: "🔪", inventory: "🏬" };
  function paintPartBar() {
    const bar = $("#partBar");
    bar.hidden = !multi();
    if (!multi()) return;
    bar.innerHTML = `<span class="sub small">${esc(L("Your screens"))}:</span>` + session.roles.map(r =>
      `<button type="button" data-part="${r}"${r === session.role ? ' class="on" aria-current="true"' : ""}><span aria-hidden="true">${PART_ICON[r] || "•"}</span> ${esc(L(ROLE_NAMES[r] || r))}</button>`).join("");
    bar.querySelectorAll("[data-part]").forEach(b => b.addEventListener("click", () => {
      if (b.dataset.part === session.role) return;
      session.role = b.dataset.part;
      sessionStorage.setItem("selam-admin", JSON.stringify(session));
      location.reload(); // every screen starts again as that role, nothing of the other part stays on screen
    }));
  }

  window.SelamAdmin = { api, toast, esc, L, lang: () => I18N.lang(), session: () => session, asRole: () => asRole(), viewing: () => !!viewAs, can, isAdmin, beep: () => beep(), openView: n => openView(n), hbars, barChart, dayLabel,
    qrDataUrl: (t, px) => qrDataUrl(t, px), roleName: r => ROLE_NAMES[r] || r };

  // screens the admin switched off for this role (Settings): not in the menu; with none left, a short note instead
  function hideOff() {
    if (!session || isAdmin()) { $("#viewsOff").hidden = true; return; }
    (session.offViews || []).forEach(v => $$(`.views [data-view="${v}"]`).forEach(b => { b.hidden = true; }));
    const none = session.roleOff || !$$(".views [data-view]").some(b => !b.hidden);
    $("#viewsOff").hidden = !none;
    if (none) $$(".view").forEach(v => { v.hidden = true; });
  }
  // The Ethiopian calendar while the page is in Amharic (ethcal.js): dates on screen and date fields
  if (window.EthCal) {
    EthCal.auto(() => I18N.lang());
    $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => EthCal.refresh(), 0)));
  }
  function showApp() {
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#who").innerHTML = `${esc(session.name)} · <span>${esc(session.title || L(ROLE_NAMES[session.role] || session.role))}${multi() ? " → " + esc(L(ROLE_NAMES[session.role])) : ""}</span>`;
    paintPartBar();
    if (can("manager")) staffBadge();
    viewAs = null; $("#asRoleBar").hidden = true;
    $$("[data-admin]").forEach(b => { b.hidden = !isAdmin(); });
    $$("[data-roles]").forEach(b => { b.hidden = !can(b.dataset.roles); });
    if (isAdmin()) adminTabs();
    hideOff();
    // the admin may have turned screens on or off since the last sign-in
    if (!isAdmin()) api("me").then(d => {
      const now = d.offViews || [], roles = d.roles || [session.role];
      // the admin changed the combined role since the sign-in: the parts follow at once
      if (roles.join() !== (session.roles || [session.role]).join()) {
        session.roles = roles;
        if (!roles.includes(session.role)) session.role = roles[0];
        sessionStorage.setItem("selam-admin", JSON.stringify(session));
        location.reload(); return;
      }
      if (now.join() === (session.offViews || []).join() && !!d.roleOff === !!session.roleOff) return;
      session.offViews = now; session.roleOff = !!d.roleOff; sessionStorage.setItem("selam-admin", JSON.stringify(session));
      $$("[data-roles]").forEach(b => { b.hidden = !can(b.dataset.roles); });
      hideOff(); setupNav();
      const cur = $(".views [data-view].active");
      if (!cur || cur.hidden) { const first = $$(".views [data-view]").find(b => !b.hidden); if (first) openView(first.dataset.view); }
    }).catch(() => {});
    // The owner and the general manager look, but do not change anything (and the manager gets no money from the server)
    document.body.classList.toggle("viewer", ["owner", "manager"].includes(session.role));
    // The rooms coordinator gets a simple screen: four buttons at the bottom (Rooms → roomBar).
    // The admin gets the same Rooms screen (plus Room settings), and keeps the menu for everything else.
    document.body.classList.toggle("rc-only", session.role === "rooms");
    rcFirst = true;
    document.body.classList.toggle("no-money", session.role === "manager");
    setupNav();
    const butcher = session.role === "butcher";
    // The butcher sees only meat supply requests: no type filter needed
    $("#kindFilter").hidden = butcher;
    $(".view[data-view=orders] h2").textContent = L(butcher ? "Meat supply requests" : "Website requests");
    dispatchEvent(new CustomEvent("admin:start")); // admin-floor.js: waiters, stations, cashiers, stock
    const FIRST = { admin: "reports", owner: "reports", manager: "reports", finance: "finance", inventory: "store", kitchen: "kitchen", butcher: "butcher", waiter: "waiter", barista: "bar", cashier: "cashier", meatcashier: "cashier" };
    const firstView = FIRST[session.role] || "rooms", fb = $(`.views [data-view="${firstView}"]`);
    openView(fb && fb.hidden ? (($$(".views [data-view]").find(b => !b.hidden) || fb).dataset.view) : firstView);
    hideOff();
    if (isAdmin()) loadDashboard();
    if (["manager", "owner"].includes(session.role)) { loadOrders(); clearInterval(foodTimer); foodTimer = setInterval(() => { if (!document.hidden) loadOrders(); }, 60000); }
    if (["waiter", "barista", "cashier", "meatcashier", "manager", "owner", "finance"].includes(session.role)) { $("#foodBadge").hidden = true; return; }
    if (butcher) {
      loadOrders();
      clearInterval(foodTimer);
      foodTimer = setInterval(() => { if (!document.hidden) loadOrders(); }, 60000); // new requests show up by themselves
      return;
    }
    if (!can("reception kitchen")) { $("#foodBadge").hidden = true; return; } // rooms coordinator: no kitchen
    if (can("reception")) loadOrders();
    if (isAdmin()) loadRes(); // reception opens on Rooms, which loads them
    // The kitchen list refreshes by itself, so new orders show up (and ring) on any screen
    loadFood(true);
    clearInterval(foodTimer);
    foodTimer = setInterval(() => loadFood(true), 20000);
  }

  /* ================= Views ================= */
  /* Navigation: a person with one job sees only that screen (no tabs); two or three screens show as tabs;
     the owner and the general manager get one "Sections" button that opens a short list of all their screens. */
  const tabs = () => $$(".views button").filter(b => !b.hidden);
  // Every screen has an icon: beside the name on a computer, above it in the phone's bottom tab bar
  const ICONS = { reports: "📊", overview: "🌐", depts: "🏢", kpi: "🏅", rooms: "🛏", kitchen: "🍳", waiter: "📝", bar: "🍹", butcher: "🥩",
    cashier: "💵", orders: "🧾", stock: "📦", store: "🏬", breaks: "💥", staff: "👥", leave: "🌴", tables: "🪑", dishes: "🍽", menu: "📷",
    offers: "🎁", reviews: "⭐", settings: "⚙️", team: "🗂", expenses: "🧾", meatbuy: "🐂", bulk: "🥩", counter: "🔪", salaries: "💵", meatorders: "🗓", bulkdebts: "📒",
    finance: "💼", fintax: "🏛", findishes: "🍲", finstock: "🔎", fincosts: "🧾", finbills: "📑", finreport: "📄", finentry: "✏️", suporders: "🛒", storereq: "📥", storelog: "🕘", counts: "⚖️", promo: "📣" };
  $$(".views button").forEach(b => { b.dataset.icon = ICONS[b.dataset.view] || "•"; });
  // The owner and the finance officer: their main screens in a bar fixed at the bottom (phone and computer); the rest behind "⋯ More".
  // under: screens reached from inside another one (the finance reports have their own tabs on top), so not in "More" either.
  const DOCK = {
    owner: { main: ["reports", "meatorders", "meatbuy", "offers"] },
    finance: { main: ["finance", "expenses", "finbills", "finentry"], under: { finance: ["fintax", "findishes", "finstock", "fincosts", "finreport"] } },
    meatcashier: { main: ["cashier", "counter", "bulk", "bulkdebts"] }, // butcher cashier: their 4 screens at the bottom, phone and computer
    kitchen: { main: ["kitchen", "stock", "breaks"] }, // kitchen: Kitchen, Inventory, Breakages at the bottom
    barista: { main: ["bar", "stock", "breaks"] }, // barista: Bar, Stock, Breakages at the bottom, phone and computer
    waiter: { main: ["waiter", "breaks"] }, // waiter: Take orders and Breakages at the bottom, phone and computer
    inventory: { main: ["store", "suporders", "storereq", "storelog"] }, // inventory: their 4 screens at the bottom, phone and computer
  };
  const dockOf = () => (session && DOCK[asRole()]) || null;
  const parentOf = name => { const d = dockOf(); return d && d.under ? Object.keys(d.under).find(k => d.under[k].includes(name)) || "" : ""; };
  const moreTabs = () => { const d = dockOf(); return d ? tabs().filter(b => !d.main.includes(b.dataset.view) && !parentOf(b.dataset.view)) : []; };
  function setupDock() {
    const d = dockOf();
    document.body.classList.toggle("dock", !!d);
    $$(".views button").forEach(b => b.classList.toggle("in-more", !!d && !d.main.includes(b.dataset.view)));
    const more = moreTabs();
    document.body.classList.toggle("dock-has-more", more.length > 0);
    $("#dockMore").hidden = !more.length;
    closeMore();
    return !!d;
  }
  function paintMore() {
    $("#moreMenu").innerHTML = moreTabs().map(b => {
      const badge = b.querySelector(".badge");
      return `<button type="button" data-go="${b.dataset.view}" class="${b.classList.contains("active") ? "active" : ""}"><span><span class="mi" aria-hidden="true">${b.dataset.icon || ""}</span> ${esc(label(b))}</span>${badge && !badge.hidden ? ` <span class="badge">${esc(badge.textContent)}</span>` : ""}</button>`;
    }).join("");
    $$("#moreMenu [data-go]").forEach(x => x.addEventListener("click", () => { closeMore(); openView(x.dataset.go); }));
  }
  function closeMore() { $("#moreMenu").hidden = true; $("#moreBtn").setAttribute("aria-expanded", "false"); }
  $("#moreBtn").addEventListener("click", e => {
    e.stopPropagation();
    const open = $("#moreMenu").hidden;
    if (open) paintMore();
    $("#moreMenu").hidden = !open;
    $("#moreBtn").setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", e => { if (!e.target.closest("#dockMore")) closeMore(); });
  addEventListener("keydown", e => { if (e.key === "Escape") closeMore(); });
  setInterval(() => { if (session && !$("#dockMore").hidden) $("#moreDot").hidden = !moreTabs().some(b => { const x = b.querySelector(".badge"); return x && !x.hidden; }); }, 2000);
  addEventListener("admin:stop", () => { document.body.classList.remove("dock", "dock-has-more"); $("#dockMore").hidden = true; });
  // Most staff have two to five screens: plain tabs (at the bottom on a phone). Only the manager and admin need the grouped menu.
  function setupNav() {
    document.body.classList.toggle("admin-home", isAdmin() && !viewAs);
    if (setupDock()) {
      document.body.classList.remove("tabbar");
      $(".views").hidden = false;
      document.body.classList.remove("tabbar");
      $("#navWrap").hidden = true;
      $("#navMenu").hidden = true;
      paintAddMenu();
      return;
    }
    const home = isAdmin() && !viewAs; // the admin's own screen: overview tabs + ☰ Customize
    const n = tabs().length, menuMode = !home && n > 5;
    $(".views").hidden = n <= 1 || menuMode;
    document.body.classList.toggle("tabbar", n > 1 && !menuMode && !home);
    document.body.classList.toggle("admin-home", home); // the report pages: a plain row under the header, never hidden
    $("#navWrap").hidden = !(menuMode || home);
    $("#navWrap").classList.toggle("custom", home);
    if (home) $("#navCurrent").textContent = L("Customize");
    $("#navMenu").hidden = true;
    paintAddMenu();
  }

  /* ---- Roles: the admin opens any role's screen, the same one that role sees (same tabs, same bottom bar) ---- */
  const ROLE_PANEL = [
    ["owner", "👑", "Reports, meat orders, salaries"], ["manager", "🧭", "Every department, information and changes"], ["finance", "💼", "Finance reports, costs, taxes"],
    ["reception", "🛎", "Bookings, kitchen, website orders"], ["rooms", "🛏", "Applications, calendar, book a room, QR"], ["kitchen", "🍳", "Food to cook, stock"],
    ["waiter", "📝", "Take orders at the tables"], ["barista", "🍹", "Drinks to make, stock"], ["cashier", "💵", "Bills and payments"],
    ["butcher", "🥩", "Meat to cut, meat supply requests"], ["meatcashier", "🔪", "Counter sales, bulk sales, debts"], ["inventory", "🏬", "Store, requests, suppliers"],
  ];
  // the admin's own screen: the overview pages as tabs; the settings are in ☰ Customize
  const ADMIN_HOME = ["reports", "orders", "promo", "counts", "overview", "depts", "kpi"];
  const adminTabs = () => $$(".views button").forEach(b => { b.hidden = !ADMIN_HOME.includes(b.dataset.view); });
  const viewsOfRole = r => $$(".views button[data-roles]").filter(b => b.dataset.roles.split(" ").includes(r));
  const FIRST_VIEW = { admin: "reports", owner: "reports", manager: "reports", finance: "finance", inventory: "store", kitchen: "kitchen", butcher: "butcher", waiter: "waiter", barista: "bar", cashier: "cashier", meatcashier: "cashier", reception: "rooms", rooms: "rooms" };
  function paintAddMenu() {
    $("#addWrap").hidden = !(session && isAdmin());
    $("#addMenu").hidden = true;
    if (!isAdmin()) return;
    $("#addMenu").innerHTML = `<p class="roles-head">${esc(L("Open the screen of a role, exactly as they see it"))}</p>
      <button type="button" data-as=""${viewAs ? "" : ' class="on"'}><span class="ri" aria-hidden="true">🛡</span><span><b>${esc(L("Admin"))}</b><small>${esc(L("Your own screen: overview and ☰ Customize"))}</small></span></button>` +
      ROLE_PANEL.map(([r, icon, what]) => `<button type="button" data-as="${r}"${viewAs === r ? ' class="on"' : ""}><span class="ri" aria-hidden="true">${icon}</span><span><b>${esc(L(ROLE_NAMES[r]))}</b><small>${esc(L(what))}</small></span></button>`).join("");
    $$("#addMenu [data-as]").forEach(b => b.addEventListener("click", () => { $("#addMenu").hidden = true; $("#addBtn").setAttribute("aria-expanded", "false"); viewRole(b.dataset.as || null); }));
  }
  function viewRole(r) {
    if (!isAdmin()) return;
    viewAs = r || null;
    closeNav();
    if (viewAs) { const mine = new Set(viewsOfRole(viewAs)); $$(".views button").forEach(b => { b.hidden = !mine.has(b); }); }
    else adminTabs();
    const as = asRole();
    document.body.classList.toggle("viewer", ["owner", "manager"].includes(as));
    document.body.classList.toggle("no-money", as === "manager");
    document.body.classList.toggle("rc-only", as === "rooms");
    $("#kindFilter").hidden = as === "butcher";
    $(".view[data-view=orders] h2").textContent = L(as === "butcher" ? "Meat supply requests" : "Website requests");
    rcFirst = true;
    $("#asRoleBar").hidden = !viewAs;
    if (viewAs) $("#asRoleText").textContent = `${L("You are seeing the screen of")}: ${L(ROLE_NAMES[viewAs])}`;
    $("#who").innerHTML = `${esc(session.name)} · <span>${esc(viewAs ? `${L("Admin")} → ${L(ROLE_NAMES[viewAs])}` : session.title || L(ROLE_NAMES[session.role]))}</span>`;
    setupNav();
    const first = FIRST_VIEW[as] || "reports", fb = $(`.views [data-view="${first}"]`);
    openView(fb && !fb.hidden ? first : ((tabs()[0] || {}).dataset || {}).view || "reports");
    scrollTo(0, 0);
  }
  $("#asRoleBack").addEventListener("click", () => viewRole(null));
  $("#asRoleSwitch").addEventListener("click", e => { e.stopPropagation(); paintAddMenu(); $("#addMenu").hidden = false; $("#addBtn").setAttribute("aria-expanded", "true"); scrollTo(0, 0); });
  $("#addBtn").addEventListener("click", e => {
    e.stopPropagation();
    const open = $("#addMenu").hidden;
    $("#addMenu").hidden = !open;
    $("#addBtn").setAttribute("aria-expanded", String(open));
    $("#navMenu").hidden = true;
  });
  document.addEventListener("click", e => { if (!e.target.closest("#addWrap")) $("#addMenu").hidden = true; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(paintAddMenu, 0)));
  const label = b => b.cloneNode(true).childNodes[0].textContent.trim();
  // The menu lists the screens under a few headings (data-group on each tab), so nobody has to read one long list
  // The pages where the general manager changes things; on every other page they only look
  const MANAGER_EDITS = ["team", "staff", "leave", "tables", "dishes", "reviews"];
  const GROUPS = [["reports", "Reports", "📊"], ["finance", "Finance", "💼"], ["work", "Daily work", "🛎"], ["stock", "Stock", "📦"], ["team", "Team", "👥"], ["menu", "Menu & guests", "🍽"], ["setup", "Setup", "⚙️"]];
  function paintNavMenu() {
    const item = b => {
      const badge = b.querySelector(".badge");
      return `<button type="button" data-go="${b.dataset.view}" class="${b.classList.contains("active") ? "active" : ""}"><span><span class="mi" aria-hidden="true">${b.dataset.icon || ""}</span> ${esc(label(b))}</span>${badge && !badge.hidden ? ` <span class="badge">${esc(badge.textContent)}</span>` : ""}</button>`;
    };
    if (isAdmin() && !viewAs) { paintCustom(); return; }
    const all = tabs(), mgr = asRole() === "manager";
    const groups = list => GROUPS.map(([g, name, icon]) => {
      const l = list.filter(b => (b.dataset.group || "work") === g);
      return l.length ? `<div class="nav-group"><h4><span aria-hidden="true">${icon}</span> ${esc(L(name))}</h4>${l.map(item).join("")}</div>` : "";
    }).join("");
    // The general manager: the pages where they make changes, apart from the pages that only inform
    $("#navMenu").classList.remove("split"); $("#navMenu").classList.add("nav2");
    paintNav2(all); return; // the general manager: the same sections as the admin's menu (pages they can only look at say so at the top)
    $("#navMenu").innerHTML = !mgr ? groups(all) :
      `<div class="nav-part nav-edit"><h3>✏️ ${esc(L("Make changes"))}</h3><div class="nav-group">${MANAGER_EDITS.map(v => all.find(b => b.dataset.view === v)).filter(Boolean).map(item).join("")}</div></div>` +
      `<div class="nav-part nav-look"><h3>👀 ${esc(L("Information only"))}</h3>${groups(all.filter(b => !MANAGER_EDITS.includes(b.dataset.view)))}</div>`;
    $$("#navMenu [data-go]").forEach(x => x.addEventListener("click", () => { closeNav(); openView(x.dataset.go); }));
  }
  /* ---- The admin's menu: a few big sections, each with small groups and a line on what every page is for ---- */
  const NAV_SECTIONS = [
    { k: "overview", icon: "📊", name: "Overview", desc: "How the business is doing, website requests", subs: [["Reports", ["reports", "overview", "depts", "kpi"]], ["From the website", ["orders"]]] },
    { k: "guests", icon: "🛏", name: "Rooms & guests", desc: "Bookings, online applications, reviews and offers", subs: [["Rooms", ["rooms"]], ["Guests", ["reviews", "offers", "promo"]]] },
    { k: "restaurant", icon: "🍽", name: "Restaurant", desc: "Orders, kitchen, bar and cashier", subs: [["Take and serve", ["waiter", "kitchen", "bar"]], ["Payment", ["cashier"]]] },
    { k: "butchery", icon: "🥩", name: "Butchery", desc: "Meat counter, bulk sales and buying meat", subs: [["Sell", ["butcher", "counter", "bulk", "bulkdebts"]], ["Plan and buy", ["meatorders", "meatbuy"]]] },
    { k: "stock", icon: "📦", name: "Stock & store", desc: "What is in stock, requests and suppliers", subs: [["In stock", ["stock", "store", "breaks"]], ["Requests and buying", ["storereq", "suporders", "storelog"]], ["Checks", ["counts"]]] },
    { k: "money", icon: "💼", name: "Money", desc: "Finance reports, costs, bills and taxes", subs: [["Reports", ["finance", "finreport", "findishes"]], ["Costs and bills", ["expenses", "fincosts", "finbills", "finentry"]], ["Checks and taxes", ["finstock", "fintax"]]] },
    { k: "team", icon: "👥", name: "Team", desc: "Staff, work plan, holidays and salaries", subs: [["People", ["staff", "team", "leave"]], ["Pay", ["salaries"]]] },
    { k: "setup", icon: "⚙️", name: "Menu & settings", desc: "Dishes, website, rooms, tables and settings", subs: [["Menu and website", ["dishes", "menu"]], ["Settings", ["tables", "settings"]]] },
  ];
  const NAV_DESC = {
    reports: "Sales, guests and what needs you today", overview: "Website visits and online orders", depts: "Each department's numbers", kpi: "How each staff member is doing",
    rooms: "Online applications, calendar, bookings and check-in", reviews: "What guests wrote; show or hide them", offers: "Special offers for clients",
    waiter: "Take orders at the tables", orders: "Catering, events and meat supply requests from the website", kitchen: "Food orders to cook", bar: "Drinks to make", cashier: "Bills and payments at the tables",
    butcher: "Meat to cut at the counter", counter: "Sell meat at the counter", bulk: "Big meat orders for hotels and shops", bulkdebts: "Who still owes for meat",
    meatorders: "Planned bulk meat orders", meatbuy: "Animals and meat bought",
    stock: "Drinks and food in the kitchen and bar", store: "Goods kept in the store", breaks: "Broken or lost items",
    storereq: "What the kitchen and bar asked for", suporders: "Orders sent to suppliers", storelog: "Everything that came in or went out", counts: "Counts below or above the system", promo: "Send an offer by email to your customers",
    finance: "Profit, income and costs", finreport: "The report for the month", findishes: "Which dishes earn the most",
    expenses: "Record a cost", fincosts: "Every cost in one list", finbills: "Bills to pay and money owed to you", finentry: "Enter monthly figures",
    finstock: "Count the stock and compare", fintax: "VAT, pension and other taxes",
    staff: "Staff accounts, roles and passwords", team: "Who works where and when", leave: "Days off and holidays", salaries: "Pay each month",
    dishes: "Dishes, prices and recipes", menu: "The website menu and its photos", tables: "Room numbers and restaurant tables", settings: "Payments, prices on the website and more",
  };
  let navCat = null, navRecent = [];
  try { navRecent = JSON.parse(localStorage.getItem("selam-nav-recent") || "[]"); } catch (_) {}
  addEventListener("admin:view", e => {
    navRecent = [e.detail, ...navRecent.filter(v => v !== e.detail)].slice(0, 4);
    try { localStorage.setItem("selam-nav-recent", JSON.stringify(navRecent)); } catch (_) {}
  });
  function paintNav2(all) {
    const byView = v => all.find(b => b.dataset.view === v);
    const known = new Set(NAV_SECTIONS.flatMap(c => c.subs.flatMap(([, vs]) => vs)));
    const rest = all.filter(b => !known.has(b.dataset.view)).map(b => b.dataset.view); // never lose a page
    const cats = NAV_SECTIONS.map(c => ({ ...c, subs: c.subs.map(([n, vs]) => [n, vs.filter(byView)]).filter(([, vs]) => vs.length) }))
      .concat(rest.length ? [{ k: "other", icon: "•", name: "Other", desc: "More pages", subs: [["", rest]] }] : []).filter(c => c.subs.length);
    const badgeOf = v => { const x = byView(v) && byView(v).querySelector(".badge"); return x && !x.hidden ? +x.textContent || 1 : 0; };
    const views = c => c.subs.flatMap(([, vs]) => vs);
    const active = (all.find(b => b.classList.contains("active")) || {}).dataset || {};
    if (!navCat || !cats.some(c => c.k === navCat)) navCat = (cats.find(c => views(c).includes(active.view)) || cats[0]).k;
    const item = v => { const b = byView(v), n = badgeOf(v);
      return `<button type="button" class="nav2-item${v === active.view ? " active" : ""}" data-go="${v}"><span class="mi" aria-hidden="true">${b.dataset.icon || ""}</span>
        <span class="nav2-t"><b>${esc(label(b))}</b><small>${esc(L(NAV_DESC[v] || ""))}</small></span>${n ? `<span class="badge">${n}</span>` : ""}</button>`; };
    const recent = navRecent.filter(byView);
    $("#navMenu").innerHTML = `<div class="nav2-top"><input type="search" class="nav2-search" placeholder="${esc(L("Find a page…"))}" aria-label="${esc(L("Find a page…"))}">
        ${recent.length ? `<div class="nav2-recent"><span>${L("Recent")}:</span>${recent.map(v => `<button type="button" data-go="${v}">${byView(v).dataset.icon || ""} ${esc(label(byView(v)))}</button>`).join("")}</div>` : ""}</div>
      <div class="nav2-body"><div class="nav2-cats">${cats.map(c => { const n = views(c).reduce((a, v) => a + badgeOf(v), 0);
        return `<button type="button" class="nav2-cat${c.k === navCat ? " on" : ""}" data-cat="${c.k}"><span class="nav2-ci" aria-hidden="true">${c.icon}</span>
          <span class="nav2-t"><b>${esc(L(c.name))}</b><small>${esc(L(c.desc))}</small></span>${n ? `<span class="badge">${n}</span>` : ""}</button>`; }).join("")}</div>
      <div class="nav2-items"></div></div>`;
    const menu = $("#navMenu"), pane = menu.querySelector(".nav2-items");
    const showCat = (k, open) => {
      navCat = k; const c = cats.find(x => x.k === k);
      menu.querySelectorAll(".nav2-cat").forEach(b => b.classList.toggle("on", b.dataset.cat === k));
      pane.innerHTML = `<button type="button" class="nav2-back" data-back>← ${L("All sections")}</button><h3>${c.icon} ${esc(L(c.name))}</h3>` +
        c.subs.map(([n, vs]) => `<div class="nav2-sub">${n ? `<h4>${esc(L(n))}</h4>` : ""}${vs.map(item).join("")}</div>`).join("");
      if (open) menu.classList.add("nav2-open");
      bindGo();
    };
    const bindGo = () => {
      menu.querySelectorAll("[data-go]").forEach(x => { x.onclick = () => { closeNav(); openView(x.dataset.go); }; });
      menu.querySelectorAll("[data-back]").forEach(x => { x.onclick = e => { e.stopPropagation(); menu.classList.remove("nav2-open"); }; });
    };
    menu.classList.remove("nav2-open");
    menu.querySelectorAll(".nav2-cat").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); showCat(b.dataset.cat, true); }));
    const search = menu.querySelector(".nav2-search");
    search.addEventListener("click", e => e.stopPropagation());
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      if (!q) { menu.classList.remove("nav2-open"); showCat(navCat, false); return; }
      const hits = all.filter(b => (label(b) + " " + L(NAV_DESC[b.dataset.view] || "") + " " + (NAV_DESC[b.dataset.view] || "")).toLowerCase().includes(q)).map(b => b.dataset.view);
      pane.innerHTML = `<button type="button" class="nav2-back" data-back>← ${L("All sections")}</button><h3>🔎 ${esc(L("Found"))} (${hits.length})</h3>` +
        (hits.length ? `<div class="nav2-sub">${hits.map(item).join("")}</div>` : `<p class="none">${L("No page with that name.")}</p>`);
      menu.classList.add("nav2-open"); bindGo();
    });
    showCat(navCat, false);
    setTimeout(() => { if (matchMedia("(min-width: 801px)").matches) search.focus(); }, 30);
  }

  /* ---- ☰ Customize (admin): only what the admin sets up, by area. The work screens themselves are under Roles. ---- */
  const CUSTOM = [
    { k: "rooms", icon: "🛏", name: "Rooms", desc: "Prices, rooms in service, times", items: [
      { icon: "💲", name: "Room prices, rooms in service, check-in times", desc: "The prices the rooms coordinator picks from", run: () => openRoomSettings() },
      { icon: "🔢", name: "Room names and codes", desc: "The rooms listed for bookings", view: "tables", card: "#layoutRows" },
      { icon: "👁", name: "Room prices on the website", desc: "Show or hide them", view: "settings", card: "#roomPriceCard" } ] },
    { k: "restaurant", icon: "🍽", name: "Restaurant & bar", desc: "Dishes, tables, online orders", items: [
      { icon: "🍲", name: "Dishes, prices and recipes", desc: "What the waiters and the kitchen see", view: "dishes" },
      { icon: "🪑", name: "Tables", desc: "The tables the waiters pick", view: "tables" },
      { icon: "🛵", name: "Online food orders", desc: "On or off, hours, fasting days", view: "settings", card: "#foodCard" },
      { icon: "👁", name: "Menu prices on the website", desc: "Show or hide them", view: "settings", card: "#menuPriceCard" } ] },
    { k: "website", icon: "🌐", name: "Website", desc: "Menu, photos, offers, reviews, payment", items: [
      { icon: "📷", name: "Website menu & photos", desc: "What guests see on the menu page", view: "menu" },
      { icon: "🎁", name: "Offers to clients", desc: "Special offers", view: "offers" },
      { icon: "⭐", name: "Reviews", desc: "Show or hide what guests wrote", view: "reviews" },
      { icon: "📱", name: "Online payment with telebirr", desc: "On or off, and the connection", view: "settings", card: ["#payCard", "#tbForm"] } ] },
    { k: "team", icon: "👥", name: "Staff & roles", desc: "Accounts, screens of each role", items: [
      { icon: "🔑", name: "Staff accounts and passwords", desc: "Add people, give them a role, new roles", view: "staff" },
      { icon: "🧩", name: "Screens for each role", desc: "Turn a role's screens on or off", view: "settings", card: "#roleScreens" },
      { icon: "🧭", name: "What the general manager can use", desc: "Turn parts on or off", view: "settings", card: "#gmForm" } ] },
    { k: "company", icon: "🏢", name: "Company", desc: "Name, TIN and VAT on receipts", items: [
      { icon: "🧾", name: "Company details on bills and receipts", desc: "Name, TIN, VAT number, address", view: "settings", card: "#companyForm" } ] },
  ];
  let customCat = "rooms", focused = [];
  async function openRoomSettings() {
    if (!roomInfo) { try { await loadRes(); } catch (_) {} }
    if (roomInfo) $("#roomSettingsBtn").click(); else toast(L("Something went wrong."), true);
  }
  // Show only the part of a settings page the admin picked (the rest comes back with "Show all")
  function unfocusCard() { focused.forEach(x => { x.hidden = false; }); focused = []; $$(".focus-all").forEach(x => x.remove()); }
  function focusCard(view, sels) {
    const v = $(`.view[data-view="${view}"]`), targets = [].concat(sels).map(q => $(q)).filter(Boolean);
    if (!v || !targets.length) return;
    const keep = new Set();
    targets.forEach(t => { for (let x = t; x && x !== v; x = x.parentElement) keep.add(x); });
    const walk = el => [...el.children].forEach(c => {
      if (keep.has(c)) { if (!targets.includes(c)) walk(c); return; }
      if (el === v && c.classList.contains("bar")) return;
      if (!c.hidden) { c.hidden = true; focused.push(c); }
    });
    walk(v);
    const back = document.createElement("p"); back.className = "focus-all";
    back.innerHTML = `<button type="button" class="link">${esc(L("Show all settings on this page"))}</button>`;
    back.querySelector("button").onclick = unfocusCard;
    v.append(back);
  }
  function runCustom(it) {
    closeNav();
    if (it.run) { it.run(); return; }
    openView(it.view);
    $("#navCurrent").textContent = `${L("Customize")} · ${L(it.name)}`;
    if (it.card) focusCard(it.view, it.card);
    const t = it.card && $([].concat(it.card)[0]);
    (t || $(`.view[data-view="${it.view}"]`)).scrollIntoView({ block: "start" });
    if (t && it.view === "tables") { const blk = t.closest(".card") || t; blk.classList.add("flash"); setTimeout(() => blk.classList.remove("flash"), 1600); }
  }
  function paintCustom() {
    const menu = $("#navMenu");
    menu.classList.remove("split"); menu.classList.add("nav2");
    const item = (it, i, k) => `<button type="button" class="nav2-item" data-ci="${k}:${i}"><span class="mi" aria-hidden="true">${it.icon}</span><span class="nav2-t"><b>${esc(L(it.name))}</b><small>${esc(L(it.desc))}</small></span></button>`;
    menu.innerHTML = `<div class="nav2-top"><p class="nav2-note">⚙️ ${esc(L("Customize: what you set up for each area. The work screens of every role are under the Roles button."))}</p></div>
      <div class="nav2-body"><div class="nav2-cats">${CUSTOM.map(c => `<button type="button" class="nav2-cat${c.k === customCat ? " on" : ""}" data-cat="${c.k}"><span class="nav2-ci" aria-hidden="true">${c.icon}</span>
        <span class="nav2-t"><b>${esc(L(c.name))}</b><small>${esc(L(c.desc))}</small></span></button>`).join("")}</div><div class="nav2-items"></div></div>`;
    const pane = menu.querySelector(".nav2-items");
    const show = (k, open) => {
      customCat = k; const c = CUSTOM.find(x => x.k === k);
      menu.querySelectorAll(".nav2-cat").forEach(b => b.classList.toggle("on", b.dataset.cat === k));
      pane.innerHTML = `<button type="button" class="nav2-back" data-back>← ${L("All areas")}</button><h3>${c.icon} ${esc(L(c.name))}</h3><div class="nav2-sub">${c.items.map((it, i) => item(it, i, k)).join("")}</div>`;
      pane.querySelectorAll("[data-ci]").forEach(b => { b.onclick = () => { const [ck, i] = b.dataset.ci.split(":"); runCustom(CUSTOM.find(x => x.k === ck).items[+i]); }; });
      pane.querySelector("[data-back]").onclick = e => { e.stopPropagation(); menu.classList.remove("nav2-open"); };
      if (open) menu.classList.add("nav2-open");
    };
    menu.classList.remove("nav2-open");
    menu.querySelectorAll(".nav2-cat").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); show(b.dataset.cat, true); }));
    show(customCat, false);
  }

  const closeNav = () => { $("#navMenu").hidden = true; $("#navBtn").setAttribute("aria-expanded", "false"); };
  $("#navBtn").addEventListener("click", e => {
    e.stopPropagation();
    const open = $("#navMenu").hidden;
    if (open) paintNavMenu();
    $("#navMenu").hidden = !open;
    $("#navBtn").setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", e => { if (!$("#navWrap").contains(e.target)) closeNav(); });
  addEventListener("keydown", e => { if (e.key === "Escape") closeNav(); });
  // a dot on the Sections button when something is waiting somewhere
  setInterval(() => { if (session && !$("#navWrap").hidden) $("#navDot").hidden = (isAdmin() && !viewAs) || !tabs().some(b => { const x = b.querySelector(".badge"); return x && !x.hidden; }); }, 2000);

  // A clear "information only" line on the pages the general manager cannot change
  function lookOnly(name) {
    const v = $(`.view[data-view="${name}"]`);
    if (!v) return;
    let p = v.querySelector(":scope > .look-only");
    const show = session && asRole() === "manager" && !MANAGER_EDITS.includes(name);
    if (show && !p) { p = document.createElement("p"); p.className = "look-only"; v.prepend(p); }
    if (p) { p.hidden = !show; p.textContent = `👀 ${L("Information only: you can look here; changes are made by the staff of this area.")}`; }
  }
  function openView(name) {
    dispatchEvent(new CustomEvent("admin:view", { detail: name }));
    const parent = parentOf(name);
    $$(".views button").forEach(x => x.classList.toggle("active", x.dataset.view === name || x.dataset.view === parent));
    $("#moreBtn").classList.toggle("active", moreTabs().some(b => b.dataset.view === name));
    const tab = $(`.views button[data-view="${name}"]`);
    if (tab && !(isAdmin() && !viewAs)) $("#navCurrent").textContent = label(tab);
    unfocusCard();
    $$(".view").forEach(v => { v.hidden = v.dataset.view !== name; });
    lookOnly(name);
    if (name === "overview") drawCharts();
    if (name === "menu" && !menu) loadMenu();
    if (name === "staff" || name === "team") loadStaff();
    if (name === "rooms") loadRes();
    const rc = !!session && name === "rooms" && (asRole() === "rooms" || (isAdmin() && !viewAs));
    document.body.classList.toggle("rc", rc);
    $("#roomBar").hidden = !rc;
    if (rc && rcFirst) { rcFirst = false; setRoomTab("apps"); }
    if (name === "kitchen") loadFood();
    if (name === "settings") loadPayment();
    if (name === "orders" && session && ["manager", "owner", "admin"].includes(session.role)) loadOrders();
    dispatchEvent(new CustomEvent("admin:view", { detail: name }));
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
    renderFloorStats(dash.floor);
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

  // Restaurant (orders taken by waiters at the tables), Floor.gs
  const MEAT_NAMES = { ox: "Ox", goat: "Goat", sheep: "Sheep" };
  function renderFloorStats(f) {
    $("#floorBlock").hidden = !f;
    if (!f) return;
    const tile = (label, value, note, cls) => `<div class="tile ${cls || ""}"><span>${label}</span><b>${value}</b><small>${note}</small></div>`;
    $("#floorTiles").innerHTML =
      tile("Restaurant sales", fmt(f.main + f.butcher), `ETB · ${fmt(f.tickets)} orders at the tables`) +
      tile("Kitchen & bar", fmt(f.main), "ETB, main cashier") +
      tile("Butcher dishes", fmt(f.butcher), "ETB, butcher cashier") +
      tile("Not paid yet", fmt(f.unpaid), "ETB on open tables", f.unpaid ? "alert" : "") +
      tile("Low stock", fmt(f.lowStock.length), "bar items at or below their warning level", f.lowStock.length ? "alert" : "");
    hbars($("#byWaiter"), f.byWaiter, "No orders in this period.");
    hbars($("#byMethod"), f.byMethod, "No payments in this period.");
    hbars($("#topItems"), f.topItems, "No orders in this period.");
    hbars($("#kgSold"), Object.keys(MEAT_NAMES).map(k => [`${L(MEAT_NAMES[k])} (kg)`, f.kg[k] || 0]), "No meat sold in this period.");
    $("#lowStockList").innerHTML = f.lowStock.length ? `<ul class="plain">${f.lowStock.map(([n, q, u]) => `<li><b>${esc(n)}</b>: ${fmt(q)} ${esc(u)}</li>`).join("")}</ul>` : `<p class="none">${L("Nothing is running low.")}</p>`;
  }

  function drawCharts() {
    if (!dash || !dash.visits || $(".view[data-view=overview]").hidden) return;
    if (dash.floor) barChart($("#floorChart"), dash.floor.perDay.map(d => ({
      label: dayLabel(d.day), value: d.main + d.butcher,
      tip: `<b>${dayLabel(d.day)}</b><br>ETB ${fmt(d.main + d.butcher)}<br>${L("Kitchen & bar")}: ${fmt(d.main)}<br>${L("Butcher dishes")}: ${fmt(d.butcher)}`,
    })));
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

  let ordersSeen = null;
  // The top of Website requests: how many of each kind wait, with the room applications (they are handled on Rooms)
  function webSummary(roomApps) {
    const box = $("#webSum");
    if (!box || session.role === "butcher") { if (box) box.hidden = true; return; }
    const n = kind => (orders.find(s => s.kind === kind) || { rows: [] }).rows.filter(r => (r.values.Status || "New") === "New").length;
    const canRooms = !!$('.views [data-view="rooms"]') && (isAdmin() || can("manager reception rooms"));
    const card = (icon, label, v, attr) => `<button type="button" class="web-card${v ? " has" : ""}" ${attr}><span aria-hidden="true">${icon}</span><b>${v}</b><span>${esc(L(label))}</span></button>`;
    box.hidden = false;
    box.innerHTML = card("🛏", "Room bookings to check", roomApps, canRooms ? 'data-go="rooms"' : "disabled") +
      card("🎉", "New event & catering requests", n("Catering"), 'data-k="Catering"') + card("🥩", "New meat supply requests", n("Meat"), 'data-k="Meat"');
    box.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { if (isAdmin() && !viewAs) viewRole("rooms"); else { openView("rooms"); setRoomTab("apps"); } });
    box.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { const x = $(`#kindFilter [data-kind="${b.dataset.k}"]`); if (x) x.click(); });
  }
  async function loadOrders() {
    if (!orders.length) $("#orderList").innerHTML = `<p class="none">Loading…</p>`;
    try {
      const d = await api("orders");
      orders = d.orders || [];
      const waiting = orders.reduce((n, sh) => n + sh.rows.filter(r => (r.values.Status || "New") === "New").length, 0);
      $("#newBadge").hidden = !waiting;
      $("#newBadge").textContent = waiting;
      // something new came in since the last look: sound and a message
      const keys = new Set(orders.flatMap(sh => sh.rows.filter(r => (r.values.Status || "New") === "New").map(r => sh.kind + r.row)));
      if (ordersSeen && [...keys].some(k => !ordersSeen.has(k))) { beep(); toast(`🔔 ${L("New request from the website")}`); }
      ordersSeen = keys;
      webSummary(d.roomApps || 0);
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
          ${can("reception butcher") ? `<select data-kind="${o.kind}" data-row="${o.row}" aria-label="Status">${opts}</select>` : `<span class="pill">${esc(L(status))}</span>`}</header>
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
        if (isAdmin()) loadDashboard();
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
      const [d, st] = await Promise.all([api("getMenu"), api("listStock").catch(() => ({ stock: [] }))]);
      stockItems = st.stock || [];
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
    menu.items.push({ cat, nameEn: "", nameAm: "", descEn: "", descAm: "", tag: "", photo: "", show: true, id: newId(), price: "", order: false,
      station: cat === "bar" ? "bar" : "kitchen", byKg: false, meat: "", stockId: "", stockQty: 1 });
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

  // Where a dish is made, and the stock it uses (Floor.gs)
  const STATION_NAMES = { kitchen: "Kitchen", bar: "Bar (barista)", butcher: "Butcher (raw meat)", "butcher+kitchen": "Butcher, then kitchen (tibs)" };
  let stockItems = [];
  const stationOpts = it => Object.keys(STATION_NAMES).map(k => `<option value="${k}"${k === (it.cook && it.station === "butcher" ? "butcher+kitchen" : it.station || (it.cat === "bar" ? "bar" : "kitchen")) ? " selected" : ""}>${STATION_NAMES[k]}</option>`).join("");
  const meatOpts = sel => [["", "–"], ["ox", "Ox"], ["goat", "Goat"], ["sheep", "Sheep"]].map(([k, n]) => `<option value="${k}"${k === (sel || "") ? " selected" : ""}>${n}</option>`).join("");
  const stockOpts = sel => `<option value="">${L("Nothing (not counted)")}</option>` + stockItems.filter(s => s.active || s.id === sel)
    .map(s => `<option value="${esc(s.id)}"${s.id === sel ? " selected" : ""}>${esc(s.name)}${s.unit ? ` (${esc(s.unit)})` : ""}</option>`).join("");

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
            <label class="field inline"><span>Made at</span><select data-f="station">${stationOpts(it)}</select></label>
            <label class="check"><input type="checkbox" data-f="byKg"${it.byKg ? " checked" : ""}> Sold by the kilo (price per kg)</label>
            <label class="field inline kg-only"${it.byKg ? "" : " hidden"}><span>Meat</span><select data-f="meat">${meatOpts(it.meat)}</select></label>
          </div>
          ${(it.recipe || []).length > 1 ? `<div class="row"><span class="sub small">${L("Raw materials")}: ${esc(it.recipe.map(r => { const x = (stockItems || []).find(s => s.id === r.id); return `${r.qty} ${x ? x.unit + " " + x.name : r.id}`; }).join(", "))} · ${L("change them under Dishes")}</span></div>` : `<div class="row">
            <label class="field inline"><span>Takes from stock</span><select data-f="stockId">${stockOpts(it.stockId)}</select></label>
            <label class="field inline stock-only"${it.stockId ? "" : " hidden"}><span>per serving</span><input data-f="stockQty" type="number" min="0" step="0.01" value="${esc(it.stockQty || 1)}" class="qty-in"></label>
          </div>`}
          <div class="row">
            <label class="field inline"><span class="price-label">${it.byKg ? "Price per kg (ETB)" : "Price (ETB)"}</span><input data-f="price" type="number" min="0" step="1" value="${esc(it.price)}" class="price-in"></label>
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
        if (f.dataset.f === "station") it.cook = false; // "butcher+kitchen" is read from the station value itself
        if (f.dataset.f === "show") card.classList.toggle("off", !f.checked);
        if (f.dataset.f === "byKg") { card.querySelector(".kg-only").hidden = !f.checked; card.querySelector(".price-label").textContent = L(f.checked ? "Price per kg (ETB)" : "Price (ETB)"); }
        if (f.dataset.f === "stockId") card.querySelector(".stock-only").hidden = !f.value;
        if (f.dataset.f === "stockQty") it.stockQty = Math.max(0, +f.value || 0);
        if (f.dataset.f === "stockId" || f.dataset.f === "stockQty") it.recipe = it.stockId ? [{ id: it.stockId, qty: +it.stockQty || 1 }] : [];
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

  /* ---------- Rooms: today, calendar by room, month, list ---------- */
  // Bookings that keep a room (a booking still paying with telebirr too); checked-out ones are shown faded
  const HOLDING = ["Pending", "Awaiting payment", "Confirmed", "Checked in"];
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const roomNos = r => String(r["Room number"] || "").split(/[,\s]+/).filter(Boolean);
  // The days a booking uses: nights from check-in up to (not including) check-out; a day package: its one day
  const usesDay = (r, d) => (isDay(r) ? r["Check in"] === d : r["Check in"] <= d && d < r["Check out"]);
  const roomsOf = r => Math.max(1, +r.Rooms || 1);
  let rcFirst = true; // the coordinator's Rooms screen opens on Online applications
  let roomTab = "timeline", tlStart = null, monthStart = null, pickedDay = null;
  const TL_DAYS = () => (innerWidth < 700 ? 10 : 14);

  function roomList() { return (roomInfo && roomInfo.settings && roomInfo.settings.rooms) || []; }
  const outOfService = (room, d) => room.oos && (!room.oosFrom || d >= room.oosFrom) && (!room.oosTo || d <= room.oosTo);
  function freeOn(d) {
    const rooms = roomList(), inService = rooms.filter(x => !outOfService(x, d)).length;
    const taken = reservations.filter(r => HOLDING.includes(r.Status) && usesDay(r, d)).reduce((n, r) => n + roomsOf(r), 0);
    return { free: Math.max(0, inService - taken), total: inService };
  }

  function renderCalendar() { renderToday(); renderRoomTab(); }

  function renderToday() {
    const t = todayIso(), f = freeOn(t);
    const cards = [
      ["arriving", "Arriving today", reservations.filter(RES_FILTERS.arriving[1]).length, "in"],
      ["leaving", "Leaving today", reservations.filter(RES_FILTERS.leaving[1]).length, "out"],
      ["inhouse", "Staying now", reservations.filter(RES_FILTERS.inhouse[1]).length, "stay"],
      ["pending", "To confirm", reservations.filter(RES_FILTERS.pending[1]).length, "wait"],
    ];
    $("#todayCards").innerHTML = cards.map(([k, label, n, cls]) => `<button type="button" class="today-card tc-${cls}${n ? "" : " zero"}" data-f="${k}"><b>${n}</b><span>${L(label)}</span></button>`).join("") +
      `<div class="today-card tc-free"><b>${f.free}<small>/${f.total}</small></b><span>${L(isDayNow() ? "Free tonight" : "Free today")}</span></div>`;
    $$("#todayCards [data-f]").forEach(b => b.addEventListener("click", () => { resFilter = b.dataset.f; setRoomTab("list"); renderRes(); }));
  }
  const isDayNow = () => new Date().getHours() >= 12;

  function setRoomTab(tab) {
    roomTab = tab;
    $$("#roomTab button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    $("#timelineCard").hidden = tab !== "timeline";
    $("#monthCard").hidden = tab !== "month";
    $("#listCard").hidden = tab !== "list";
    $("#appsCard").hidden = tab !== "apps";
    $("#calNav").hidden = tab === "list" || tab === "apps";
    if (document.body.classList.contains("rc")) {
      $$("#roomBar [data-rb]").forEach(b => b.classList.toggle("active", b.dataset.rb === (tab === "apps" ? "apps" : "cal")));
      $$("#calSwitch [data-cal]").forEach(b => b.classList.toggle("active", b.dataset.cal === tab));
      $("#calSwitch").hidden = !["timeline", "month"].includes(tab);
      $("#todayCards").hidden = tab === "apps";
      $("#roomsTitle").textContent = L(tab === "apps" ? "Online applications" : tab === "list" ? "Bookings" : "Calendar");
      scrollTo(0, 0);
    }
    renderRoomTab();
  }
  $$("#roomTab button").forEach(b => b.addEventListener("click", () => setRoomTab(b.dataset.tab)));
  $$("#calSwitch [data-cal]").forEach(b => b.addEventListener("click", () => setRoomTab(b.dataset.cal)));
  $$("#roomBar [data-rb]").forEach(b => b.addEventListener("click", () => {
    const k = b.dataset.rb;
    if (k === "settings") $("#roomSettingsBtn").click();
    if (k === "apps") setRoomTab("apps");
    if (k === "cal") setRoomTab(roomTab === "month" ? "month" : "timeline");
    if (k === "book") openResForm(null);
    if (k === "scan") startScan();
  }));
  $$("#calNav button").forEach(b => b.addEventListener("click", () => {
    const n = +b.dataset.nav;
    if (roomTab === "timeline") tlStart = n === 0 ? addDays(todayIso(), -1) : addDays(tlStart, n * 7);
    if (roomTab === "month") {
      if (n === 0) { monthStart = todayIso().slice(0, 8) + "01"; pickedDay = todayIso(); }
      else { const d = new Date(monthStart + "T12:00:00"); d.setMonth(d.getMonth() + n); monthStart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; pickedDay = null; }
    }
    renderRoomTab();
  }));
  function renderRoomTab() {
    if (!roomInfo) return;
    if (roomTab === "timeline") renderTimeline();
    if (roomTab === "month") renderMonth();
    if (roomTab === "list") renderRes();
    if (roomTab === "apps") renderApps();
  }

  // Calendar by room: one row per room, one column per day, a bar per booking
  function renderTimeline() {
    tlStart = tlStart || addDays(todayIso(), -1);
    const n = TL_DAYS(), days = Array.from({ length: n }, (_, i) => addDays(tlStart, i)), last = days[n - 1], t = todayIso();
    $("#calRange").textContent = `${dayLabel(days[0])} – ${dayLabel(last)}`;
    const shown = reservations.filter(r => (HOLDING.includes(r.Status) || r.Status === "Checked out") && r["Check in"] &&
      r["Check in"] <= last && (isDay(r) ? r["Check in"] : r["Check out"]) >= days[0]);
    const rooms = roomList();
    const known = new Set(rooms.map(x => x.no));
    const byRoom = {}, unassigned = [];
    shown.forEach(r => {
      const nos = roomNos(r).filter(no => known.has(no));
      if (!nos.length) unassigned.push(r); else nos.forEach(no => (byRoom[no] = byRoom[no] || []).push(r));
    });
    // Overlapping bookings in one row go on separate lines
    const lanes = list => {
      const out = [];
      list.slice().sort((a, b) => a["Check in"].localeCompare(b["Check in"])).forEach(r => {
        const end = isDay(r) ? addDays(r["Check in"], 1) : r["Check out"];
        let i = out.findIndex(l => l.end <= r["Check in"]);
        if (i < 0) { out.push({ end: "", items: [] }); i = out.length - 1; }
        out[i].end = end; out[i].items.push(r);
      });
      return out.length ? out : [{ items: [] }];
    };
    const col = d => days.indexOf(d);
    const bar = (r, lane) => {
      const s = r["Check in"] < days[0] ? 0 : col(r["Check in"]);
      const endDay = isDay(r) ? addDays(r["Check in"], 1) : r["Check out"];
      const e = endDay > last ? n : col(endDay);
      if (s < 0 || e <= s) return "";
      const nn = nights(r), more = roomsOf(r) > 1 && !roomNos(r).length ? ` ×${roomsOf(r)}` : "";
      const tip = `${r["Full name"]} · ${stayText(r)} · ${L(r.Status)}${r.Phone ? " · " + r.Phone : ""}`;
      return `<button type="button" class="tl-bar ${statusClass(r.Status).replace("st-", "k-")}${r["Check in"] < days[0] ? " cut-l" : ""}${endDay > last ? " cut-r" : ""}"
        style="grid-column:${s + 2} / ${e + 2};grid-row:${lane + 1}" data-code="${esc(r.Code)}" title="${esc(tip)}">
        <b translate="no">${esc(r["Full name"])}${more}</b><small>${isDay(r) ? L("Day") : `${nn} ${L(nn === 1 ? "night" : "nights")}`}</small></button>`;
    };
    const head = `<div class="tl-row tl-head" style="--n:${n}"><div class="tl-name">${L("Room")}</div>${days.map(d => {
      const dt = new Date(d + "T12:00:00"), we = dt.getDay() === 0 || dt.getDay() === 6;
      return `<div class="tl-day${d === t ? " today" : ""}${we ? " we" : ""}"><span>${L(WD[dt.getDay()])}</span><b>${dt.getDate()}</b></div>`;
    }).join("")}</div>`;
    const row = (label, sub, list, room) => {
      const ls = lanes(list);
      return `<div class="tl-row" style="--n:${n};--lanes:${ls.length}"><div class="tl-name" style="grid-row:1 / ${ls.length + 1}"><b translate="no">${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>` +
        days.map((d, i) => `<div class="tl-cell${d === t ? " today" : ""}${room && outOfService(room, d) ? " oos" : ""}${d < t ? " past" : ""}" style="grid-column:${i + 2};grid-row:1 / ${ls.length + 1}"
          ${room && !outOfService(room, d) && d >= t ? `data-new="${esc(room.no)}" data-day="${d}" role="button" tabindex="0" aria-label="${esc(`${L("Book room")} ${room.no} · ${d}`)}"` : ""}></div>`).join("") +
        ls.map((l, i) => l.items.map(r => bar(r, i)).join("")).join("") + `</div>`;
    };
    const free = `<div class="tl-row tl-free" style="--n:${n}"><div class="tl-name">${L("Free")}</div>${days.map(d => {
      const f = freeOn(d);
      return `<div class="tl-day ${f.free === 0 ? "full" : f.free <= Math.ceil(f.total / 4) ? "low" : ""}" title="${esc(`${f.free} / ${f.total}`)}"><b>${f.free}</b></div>`;
    }).join("")}</div>`;
    $("#timeline").innerHTML = head +
      (rooms.length ? rooms.map(room => row(`${L("No.")} ${room.no}`, room.oos && outOfService(room, t) ? L("out of service") : room.note || "", byRoom[room.no] || [], room)).join("")
        : `<p class="none">${L("No rooms yet. The admin adds them in Room settings.")}</p>`) +
      (unassigned.length ? row(L("No room yet"), L("give a room number"), unassigned, null) : "") + free;
    $$("#timeline .tl-bar").forEach(b => b.addEventListener("click", () => openRes(b.dataset.code)));
    $$("#timeline [data-new]").forEach(c => {
      const go = () => { if (can("reception rooms")) openResForm(null, { ci: c.dataset.day, room: c.dataset.new }); };
      c.addEventListener("click", go);
      c.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }

  // The day number in a calendar cell: in Amharic the Ethiopian day, with the month name on its first day
  const ethDay = d => {
    if (I18N.lang() !== "am" || !window.EthCal) return +d.slice(8);
    const e = EthCal.fromIso(d);
    return e.d === 1 ? `${e.d} <small class="m-emonth">${EthCal.MONTHS[e.m - 1]}</small>` : e.d;
  };
  // Month: how full each day is, arrivals and departures; tap a day for its guests
  function renderMonth() {
    const t = todayIso();
    monthStart = monthStart || t.slice(0, 8) + "01";
    pickedDay = pickedDay || (monthStart === t.slice(0, 8) + "01" ? t : monthStart);
    const first = new Date(monthStart + "T12:00:00");
    const lang = I18N.lang() === "am" ? "am-ET" : "en-GB";
    let title;
    if (lang === "am-ET" && window.EthCal) title = EthCal.month(monthStart.slice(0, 7));
    else try { title = first.toLocaleDateString(lang, { month: "long", year: "numeric" }); } catch (_) { title = monthStart.slice(0, 7); }
    $("#calRange").textContent = title;
    const lead = (first.getDay() + 6) % 7; // weeks start on Monday
    const gridStart = addDays(monthStart, -lead);
    const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
    const live = reservations.filter(r => HOLDING.includes(r.Status));
    $("#month").innerHTML = `<div class="m-head">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<div>${L(d)}</div>`).join("")}</div><div class="m-grid">` +
      cells.map(d => {
        const inMonth = d.slice(0, 7) === monthStart.slice(0, 7);
        const f = freeOn(d), used = f.total - f.free, pct = f.total ? Math.round((used / f.total) * 100) : 0;
        const arr = live.filter(r => r["Check in"] === d), dep = live.filter(r => !isDay(r) && r["Check out"] === d);
        return `<button type="button" class="m-day${inMonth ? "" : " out"}${d === t ? " today" : ""}${d < t ? " past" : ""}${d === pickedDay ? " picked" : ""}${f.free === 0 && f.total ? " full" : ""}" data-day="${d}">
          <span class="m-num">${ethDay(d)}</span>
          <span class="m-occ" aria-hidden="true"><i style="width:${pct}%"></i></span>
          <span class="m-free">${f.free === 0 && f.total ? L("Full") : `${f.free} ${L("free")}`}</span>
          ${arr.length || dep.length ? `<span class="m-moves">${arr.length ? `<span class="m-in" title="${esc(L("Arriving"))}">↘ ${arr.length}</span>` : ""}${dep.length ? `<span class="m-out" title="${esc(L("Leaving"))}">↗ ${dep.length}</span>` : ""}</span>` : ""}
        </button>`;
      }).join("") + `</div>`;
    $$("#month .m-day").forEach(b => b.addEventListener("click", () => { pickedDay = b.dataset.day; renderMonth(); }));
    renderDayDetail(pickedDay);
  }
  function renderDayDetail(d) {
    const live = reservations.filter(r => HOLDING.includes(r.Status));
    const arr = live.filter(r => r["Check in"] === d);
    const dep = live.filter(r => !isDay(r) && r["Check out"] === d);
    const stay = live.filter(r => usesDay(r, d) && r["Check in"] !== d);
    const taken = new Set(live.filter(r => usesDay(r, d)).flatMap(roomNos));
    const freeNos = roomList().filter(x => !outOfService(x, d) && !taken.has(x.no)).map(x => x.no);
    const f = freeOn(d);
    const people = list => list.length ? list.map(r => `<button type="button" class="dd-guest" data-code="${esc(r.Code)}"><b translate="no">${esc(r["Full name"])}</b>
      <span>${r["Room number"] ? `${L("No.")} ${esc(r["Room number"])}` : `<em>${L("no room yet")}</em>`} · ${esc(stayText(r))}</span><span class="pill ${statusClass(r.Status)}">${esc(L(r.Status))}</span></button>`).join("")
      : `<p class="none">${L("Nobody")}</p>`;
    let label;
    if (I18N.lang() === "am" && window.EthCal) label = `${EthCal.weekday(d)}፣ ${EthCal.date(d)}`;
    else try { label = new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }); } catch (_) { label = d; }
    $("#dayDetail").innerHTML = `<div class="dd-head"><h3>${esc(label)}</h3><span class="sub">${f.free} ${L("of")} ${f.total} ${L("rooms free")}${freeNos.length && freeNos.length === f.free ? `: ${freeNos.map(esc).join(", ")}` : ""}</span>
        ${can("reception rooms") && d >= todayIso() && f.free > 0 ? `<button type="button" class="btn btn-small" data-new-day="${d}">+ ${L("Book this day")}</button>` : ""}</div>
      <div class="dd-cols"><div><h4>↘ ${L("Arriving")} (${arr.length})</h4>${people(arr)}</div><div><h4>↗ ${L("Leaving")} (${dep.length})</h4>${people(dep)}</div>
        <div><h4>${L("Staying")} (${stay.length})</h4>${people(stay)}</div></div>`;
    $$("#dayDetail [data-code]").forEach(b => b.addEventListener("click", () => openRes(b.dataset.code)));
    $$("#dayDetail [data-new-day]").forEach(b => b.addEventListener("click", () => openResForm(null, { ci: b.dataset.newDay })));
  }
  addEventListener("resize", () => { if (roomTab === "timeline" && $("#timeline") && !$("#timelineCard").hidden) renderTimeline(); });

  /* ---------- Online applications: check the guest, tick every check, give a room number, approve ---------- */
  // A booking from the website waiting for staff (pay at the hotel), or one paid with telebirr that has no room yet
  const isApp = r => r.Source === "Website" && (r.Status === "Pending" || (r.Status === "Confirmed" && !r["Room number"])) &&
    (isDay(r) ? r["Check in"] : r["Check out"]) >= todayIso();
  const APP_CHECKS = [
    ["id", "The ID document is clear, and its name and number match the booking"],
    ["contact", "Phone number and email look real and complete"],
    ["stay", "Dates, package, guests and rooms make sense"],
    ["payment", "Price and payment are in order"],
  ];
  let openApp = null;
  function openApps(code) { openApp = code || null; setRoomTab("apps"); }
  function renderApps() {
    const list = reservations.filter(isApp).sort((a, b) => String(a["Check in"]).localeCompare(String(b["Check in"])) || String(a.Received).localeCompare(String(b.Received)));
    if (!list.length) { $("#appsList").innerHTML = `<p class="none">${L("No online applications are waiting.")}</p>`; return; }
    if (!list.some(r => r.Code === openApp)) openApp = list[0].Code;
    $("#appsList").innerHTML = list.map(r => {
      const paid = r.Status === "Confirmed";
      const n = roomsOf(r);
      const info = [["Phone", r.Phone], ["Email", r.Email], ["Nationality", r.Nationality], ["ID type", r["ID type"]], ["ID number", r["ID number"]],
        ["Home address", r["Home address"]], ["Package", stayNote(r)], [isDay(r) ? "Date" : "Stay", stayText(r)], ["Guests", r.Guests], ["Rooms", n],
        ["Price", money(r.Price)], ["Payment", paid ? `${r.Payment} · ${L("paid")} ${money(r.Paid)}` : r.Payment], ["Notes", r.Notes],
        ["Booked", `${r.Received} · ${r.Code}`]].filter(([, v]) => v !== "" && v != null);
      return `<details class="card app-card" data-code="${esc(r.Code)}"${r.Code === openApp ? " open" : ""}>
        <summary><b translate="no">${esc(r["Full name"])}</b><span>${esc(stayText(r))} · ${esc(stayNote(r))} · ${n} ${L(n === 1 ? "room" : "rooms")}</span>
          <span class="pill ${paid ? "st-confirmed" : "st-pending"}">${L(paid ? "Paid online · needs a room" : "Waiting for approval")}</span></summary>
        <div class="app-body">
          <dl class="res-info">${info.map(([k, v]) => `<div><dt>${esc(L(k))}</dt><dd${["Notes", "Home address", "Nationality"].includes(k) ? " data-tr" : ""}>${k === "Phone" ? `<a href="tel:${esc(String(v).replace(/[^\d+]/g, ""))}">${esc(v)}</a>` : esc(v)}</dd></div>`).join("")}</dl>
          <div class="doc-box">${r.hasDoc ? `<button type="button" class="btn btn-ghost btn-small" data-doc>${L("Show ID document")}</button><div class="app-doc"></div>` : `<p class="warn">${L("The guest sent no ID document: ask for it at arrival, or call before approving.")}</p>`}</div>
          <fieldset class="app-checks"><legend>${L("Checks")}</legend>
            ${APP_CHECKS.map(([k, t]) => `<label><input type="checkbox" data-check="${k}"> ${esc(L(t))}</label>`).join("")}
          </fieldset>
          <div class="app-rooms"><span class="app-label">${L(n === 1 ? "Room number" : "Room numbers")}</span>
            ${Array.from({ length: n }, (_, i) => `<select data-room="${i}" aria-label="${esc(L("Room number"))} ${i + 1}" disabled><option value="">${L("Loading…")}</option></select>`).join("")}
            <span class="app-free sub"></span></div>
          <div class="res-actions"><button type="button" class="btn" data-approve disabled>${L(paid ? "Save room number" : "Approve guest")}${!paid && r.Email ? ` &amp; ${L("email QR code")}` : ""}</button>
            ${paid ? "" : `<button type="button" class="link danger" data-refuse>${L("Refuse booking")}</button>`}
            <span class="spacer"></span><button type="button" class="link" data-open>${L("Open booking")}</button>
            <span class="app-why sub"></span></div>
        </div></details>`;
    }).join("");
    $$("#appsList .app-card").forEach(card => bindApp(card, list.find(r => r.Code === card.dataset.code)));
  }
  // Refuse an online application: tick the reasons; the booking is cancelled and the guest is emailed why
  let refusing = null;
  function openRefuse(r, after) {
    refusing = { r, after };
    const f = $("#refuseForm");
    f.reset();
    $("#refuseMsg").textContent = "";
    $("#refuseWho").textContent = `${r["Full name"]} · ${r.Code} · ${stayText(r)}`;
    const mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(r.Email || ""));
    f.mail.checked = mail; f.mail.disabled = !mail;
    $("#refuseMailText").textContent = mail ? `${L("Email the reasons to the guest")} (${r.Email})` : L("No email address: call the guest to tell them why.");
    $("#refuseGo").disabled = false;
    $("#refuseModal").showModal();
  }
  $("#refuseForm").addEventListener("submit", async e => {
    e.preventDefault();
    if (!refusing) return;
    const f = e.target, reasons = [...f.querySelectorAll('[name="r"]:checked')].map(x => x.value), other = f.other.value.trim();
    if (!reasons.length && !other) { $("#refuseMsg").textContent = L("Tick at least one reason, or write one."); return; }
    const { r, after } = refusing;
    $("#refuseGo").disabled = true;
    $("#refuseMsg").textContent = L("Saving…");
    try {
      const d = await api("refuseRes", { code: r.Code, reasons, other, email: f.mail.checked });
      replaceRes(d.reservation);
      $("#refuseModal").close();
      toast(d.emailed ? L("Booking refused. The guest was emailed the reasons.") : L("Booking refused. No email was sent: tell the guest by phone."));
      if (after) after();
    } catch (err) { $("#refuseMsg").textContent = err.message; $("#refuseGo").disabled = false; }
  });
  $$("#refuseModal [data-close]").forEach(b => b.addEventListener("click", () => $("#refuseModal").close()));
  $("#refuseForm").addEventListener("input", () => { $("#refuseMsg").textContent = ""; });

  function bindApp(card, r) {
    bindTranslate(card);
    card.addEventListener("toggle", () => { if (card.open) { openApp = r.Code; $$("#appsList .app-card").forEach(c => { if (c !== card) c.open = false; }); } });
    const sels = [...card.querySelectorAll("[data-room]")], boxes = [...card.querySelectorAll("[data-check]")], go = card.querySelector("[data-approve]");
    const update = () => {
      const missing = boxes.filter(b => !b.checked).length, rooms = sels.map(s => s.value), dup = rooms.filter(Boolean).length !== new Set(rooms.filter(Boolean)).size;
      // a room chosen in one list is hidden from the others
      sels.forEach(s => [...s.options].forEach(o => { o.hidden = !!o.value && o.value !== s.value && rooms.includes(o.value); }));
      go.disabled = !!missing || rooms.some(v => !v) || dup;
      card.querySelector(".app-why").textContent = missing ? `${missing} ${L(missing === 1 ? "check left" : "checks left")}` : rooms.some(v => !v) ? L("Choose the room number") : "";
    };
    boxes.forEach(b => b.addEventListener("change", update));
    sels.forEach(s => s.addEventListener("change", update));
    api("freeRooms", { type: r["Room type"] || "room", stay: isDay(r) ? "day" : "night", ci: r["Check in"], co: r["Check out"], exclude: r.Code }).then(d => {
      const free = d.rooms || [];
      sels.forEach(s => { s.innerHTML = `<option value="">${L("Choose…")}</option>` + free.map(no => `<option value="${esc(no)}">${L("No.")} ${esc(no)}</option>`).join(""); s.disabled = !free.length; });
      card.querySelector(".app-free").textContent = free.length < sels.length ? L("Not enough free rooms for these dates: free a room in the calendar first.") : `${free.length} ${L("free for these dates")}`;
      update();
    }).catch(err => { card.querySelector(".app-free").textContent = err.message; });
    update();
    const doc = card.querySelector("[data-doc]");
    if (doc) doc.addEventListener("click", async () => {
      doc.disabled = true; doc.textContent = L("Loading…");
      try {
        const d = await api("getDoc", { code: r.Code });
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(d.data), ch => ch.charCodeAt(0))], { type: d.mime }));
        card.querySelector(".app-doc").innerHTML = d.mime === "application/pdf"
          ? `<iframe src="${url}" title="ID document"></iframe><a class="link small" href="${url}" target="_blank" rel="noopener">${L("Open in a new tab")}</a>`
          : `<a href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="ID document of ${esc(r["Full name"])}"></a>`;
        doc.remove();
      } catch (err) { toast(err.message, true); doc.disabled = false; doc.textContent = L("Show ID document"); }
    });
    card.querySelector("[data-open]").addEventListener("click", () => openRes(r.Code));
    const refuse = card.querySelector("[data-refuse]");
    if (refuse) refuse.addEventListener("click", () => openRefuse(r));
    go.addEventListener("click", async () => {
      go.disabled = true;
      try {
        const d = await api("approveRes", { code: r.Code, checks: boxes.filter(b => b.checked).map(b => b.dataset.check), rooms: sels.map(s => s.value), qr: qrBase64(r.Code) });
        replaceRes(d.reservation);
        toast(r.Status === "Confirmed" ? `${L("Room")} ${d.reservation["Room number"]} ${L("saved")}` : d.emailed ? L("Approved. QR code emailed to the guest.") : L("Approved. No email address: print or show the QR code."));
      } catch (err) { toast(err.message, true); update(); }
    });
  }

  async function loadRes() {
    if (!reservations.length) $("#resList").innerHTML = `<p class="none">Loading…</p>`;
    try {
      const d = await api("listRes");
      reservations = d.reservations || [];
      roomInfo = { settings: d.settings, calendar: d.calendar, telebirr: d.telebirr };
    } catch (err) {
      $("#resList").innerHTML = `<p class="none error">${esc(err.message)}</p>`;
      return;
    }
    renderRes();
    renderCalendar();
  }

  function renderRes() {
    const pending = reservations.filter(RES_FILTERS.pending[1]).length;
    $("#pendingBadge").hidden = !pending;
    $("#pendingBadge").textContent = pending;
    const nApps = reservations.filter(isApp).length;
    $("#appsBadge").hidden = !nApps; $("#appsBadge").textContent = nApps; $("#rbAppsBadge").hidden = !nApps; $("#rbAppsBadge").textContent = nApps;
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
  $("#resSearch").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { if ($("#resSearch").value.trim() && roomTab !== "list") setRoomTab("list"); else renderRes(); }, 120);
  });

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
    renderCalendar();
  }

  function openRes(code) {
    const r = reservations.find(x => x.Code === code);
    if (!r) { toast(`No reservation with the code ${code}`, true); return; }
    const hasQr = ["Confirmed", "Checked in", "Checked out"].includes(r.Status);
    const info = [["Refusal reason", r["Refusal reason"]], ["Phone", r.Phone], ["Email", r.Email], ["Nationality", r.Nationality], ["ID type", r["ID type"]], ["ID number", r["ID number"]],
      ["Home address", r["Home address"]], ["Package", isDay(r) ? `Day package (${roomInfo ? roomInfo.settings.dayHours : ""})` : `Night package · ${nights(r)} night${nights(r) === 1 ? "" : "s"}`],
      ["Room number", r["Room number"]], [isDay(r) ? "Date" : "Check in", r["Check in"]],
      ["Check out", isDay(r) ? "" : r["Check out"]], ["Guests", r.Guests], ["Rooms", r.Rooms],
      ["Price", money(r.Price)], ["Payment", r.Payment], ["Paid", money(r.Paid)],
      ["Hold until", r.Status === "Awaiting payment" ? r["Hold until"] : ""], ["Notes", r.Notes],
      ["Booked", `${r.Received} · ${r.Source}${r["Created by"] && r["Created by"] !== r.Source ? " (" + r["Created by"] + ")" : ""}`], ["Email language", r.Language]]
      .filter(([, v]) => v !== "" && v != null);
    const today = todayIso();
    // After confirmation, only the owner can cancel (for mistakes); reception sees why the button is missing
    const ownerCancel = isAdmin() ? `<button type="button" class="link danger" data-st="Cancelled">Cancel booking</button>`
      : `<span class="none small">Only the admin can cancel a confirmed booking.</span>`;
    const room = `<div class="field inline"><span>${L(roomsOf(r) > 1 ? "Room numbers" : "Room number")}</span><input type="hidden" id="roomNo" value="${esc(r["Room number"])}"><span class="room-pick" id="roomNoPick"><span class="sub">${L("Loading…")}</span></span></div>`;
    const actions = {
      "Awaiting payment": `<span class="none">The guest is paying with telebirr. The booking confirms itself when the payment arrives.</span><button type="button" class="link danger" data-st="Cancelled">Cancel booking</button>`,
      Pending: isApp(r) ? `<button type="button" class="btn" data-act="review">Check &amp; approve</button><button type="button" class="link danger" data-st="Cancelled">Refuse booking</button>` : `${room}<button type="button" class="btn" data-st="Confirmed">Confirm${r.Email ? " &amp; email QR code" : ""}</button><button type="button" class="link danger" data-st="Cancelled">Cancel booking</button>`,
      Confirmed: `${room}<button type="button" class="btn" data-st="Checked in">Check in</button>${ownerCancel}`,
      "Checked in": `<button type="button" class="btn" data-st="Checked out">Check out</button>${ownerCancel}`,
      "Checked out": `<button type="button" class="link" data-st="Checked in">Undo check-out</button>`,
      Cancelled: `<button type="button" class="link" data-st="Pending">Reopen</button>`,
    }[r.Status] || "";
    let warn = "";
    if (r.Status === "Confirmed" && r["Check in"] !== today) warn = r["Check in"] > today ? `Arrives on ${r["Check in"]}, not today.` : `Was due to arrive on ${r["Check in"]}.`;
    if (r.Status === "Checked in" && r["Check out"] < today) warn = `Was due to leave on ${r["Check out"]}.`;
    const due = (Number(r.Price) || 0) - (Number(r.Paid) || 0);
    if (["Confirmed", "Checked in"].includes(r.Status) && r.Price && due > 0) warn += `${warn ? " " : ""}${L("Still to pay:")} ETB ${fmt(due)}.`;
    const payNow = ["Pending", "Confirmed", "Checked in"].includes(r.Status) && r.Price && due > 0
      ? `<div class="pay-now"><span>${L("The guest paid:")}</span><button type="button" class="btn btn-small" data-pay="Cash">💵 ${L("Cash")}</button><button type="button" class="btn btn-small" data-pay="telebirr">📱 telebirr</button></div>` : "";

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
      ${warn ? `<p class="warn">${esc(warn)}</p>` : ""}${payNow}
      ${r.Notes || r["Home address"] ? trButton() : ""}
      <div class="res-actions">${actions}<span class="spacer"></span><button type="button" class="btn btn-ghost" data-act="edit">Edit details</button></div>
      <div class="doc-box">
        <h3>ID document</h3>
        ${r.hasDoc ? `<button type="button" class="btn btn-ghost btn-small" data-act="doc">Show ID document</button><div id="docView"></div>` : `<p class="none">No document. Use “Edit details” to add one.</p>`}
      </div>
      <details class="history"><summary>History</summary><pre>${esc(r.History)}</pre></details>`;

    const body = $("#resBody");
    bindTranslate(body);
    body.querySelectorAll("[data-pay]").forEach(b => b.addEventListener("click", async () => {
      b.disabled = true;
      try { const d = await api("saveRes", { code: r.Code, fields: { Payment: b.dataset.pay } }); replaceRes(d.reservation); toast(`${L("Paid")}: ${b.dataset.pay === "Cash" ? L("Cash") : "telebirr"}`); openRes(r.Code); }
      catch (err) { toast(err.message, true); b.disabled = false; }
    }));
    if ($("#roomNoPick")) api("freeRooms", { type: r["Room type"] || "room", stay: isDay(r) ? "day" : "night", ci: r["Check in"], co: r["Check out"], exclude: r.Code })
      .then(d => { if ($("#roomNoPick")) fillRoomPick($("#roomNoPick"), $("#roomNo"), d.rooms || [], roomsOf(r), null); })
      .catch(err => { if ($("#roomNoPick")) $("#roomNoPick").textContent = err.message; });
    body.querySelectorAll("[data-st]").forEach(b => b.addEventListener("click", async () => {
      const status = b.dataset.st;
      if (status === "Cancelled" && r.Status === "Pending" && isApp(r)) return openRefuse(r, () => openRes(r.Code)); // an online application: reasons for the guest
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
      if (act === "review") { $("#resModal").close(); openApps(r.Code); return; }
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
  // (openResForm(null, { ci, room }) is used by the calendars)

  // Room number lists: only the rooms free for that stay (a day and a night booking may share a room on one date,
  // two of the same may not). One list per booked room; the choice is joined into "1, 2" in the hidden input.
  function fillRoomPick(box, hidden, free, n, hint) {
    const want = String(hidden.value || "").split(/[,\s]+/).filter(Boolean);
    const kept = want.filter(no => free.includes(no)), dropped = want.filter(no => !free.includes(no));
    box.innerHTML = Array.from({ length: Math.max(1, n) }, (_, i) => `<select data-pick="${i}" aria-label="${esc(L("Room number"))} ${i + 1}">
      <option value="">${L(free.length ? "Choose later" : "No room free")}</option>${free.map(no => `<option value="${esc(no)}"${kept[i] === no ? " selected" : ""}>${L("No.")} ${esc(no)}</option>`).join("")}</select>`).join("");
    const sels = [...box.querySelectorAll("select")];
    const sync = () => {
      const v = sels.map(x => x.value);
      sels.forEach(x => [...x.options].forEach(o => { o.hidden = !!o.value && o.value !== x.value && v.includes(o.value); })); // a room only once
      hidden.value = v.filter(Boolean).join(", ");
    };
    sels.forEach(x => x.addEventListener("change", sync)); sync();
    if (hint) hint.textContent = (free.length ? `${L("Free:")} ${free.join(", ")}` : L("No room is free for these dates.")) +
      (dropped.length ? ` · ${L("Room")} ${dropped.join(", ")} ${L("is taken for these dates: choose another.")}` : "");
  }

  function openResForm(r, pre) {
    editing = r;
    resForm.reset();
    $("#formMsg").textContent = "";
    $("#formTitle").textContent = r ? `Edit ${r["Full name"]} (${r.Code})` : "New reservation";
    $("#docLabel").textContent = r ? (r.hasDoc ? "Replace the ID document (optional)" : "ID document (photo or PDF) *") : "ID document (photo or PDF) *";
    $("#formSubmit").textContent = r ? "Save changes" : "Create & confirm";
    if (window.Countries) Countries.fill(resForm.elements.Nationality, I18N.lang()); // Ethiopia first and chosen; names in the page's language
    if (r) [...resForm.elements].forEach(el => {
      if (el.type === "checkbox" && el.name) { el.checked = /^yes$/i.test(String(r[el.name] || "")); return; } // older bookings with no answer stay unticked
      if (!el.name || el.type === "file" || r[el.name] == null) return;
      if (el.name === "Nationality" && window.Countries) { Countries.choose(el, r[el.name]); return; }
      if (el.name === "Stay type") { el.value = pkgName(r); return; }
      if (el.tagName === "SELECT" && r[el.name] && ![...el.options].some(o => o.value === r[el.name])) el.add(new Option(r[el.name]));
      el.value = r[el.name];
    });
    else {
      resForm.elements["Check in"].value = (pre && pre.ci) || todayIso();
      resForm.elements["Check out"].value = addDays(resForm.elements["Check in"].value, 1);
      if (pre && pre.room) resForm.elements["Room number"].value = pre.room;
    }
    priceTouched = !!(r && r.Price) && isAdmin();
    // The price comes from the admin's Room settings; only the admin can change it for one booking
    resForm.elements.Price.readOnly = !isAdmin();
    resForm.elements.Price.classList.toggle("locked", !isAdmin());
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
      $("#priceHint").textContent = !isAdmin() ? (price ? L("Set by the admin in Room settings") : L("No price set yet: the admin sets it in Room settings"))
        : price ? `${L("List price:")} ETB ${fmt(price)}` : L("No price set (Room settings)");
      if (!priceTouched || !isAdmin()) el.Price.value = price || "";
    }
    const ci = el["Check in"].value, co = day ? ci : el["Check out"].value;
    if (!ci || !co) return;
    const my = ++freeSeq;
    $("#roomPick").innerHTML = `<span class="sub">${L("Loading…")}</span>`;
    api("freeRooms", { type, stay: day ? "day" : "night", ci, co, exclude: editing ? editing.Code : "" }).then(d => {
      if (my !== freeSeq) return;
      fillRoomPick($("#roomPick"), el["Room number"], d.rooms || [], rooms, $("#freeHint"));
    }).catch(err => { $("#freeHint").textContent = err.message; });
  }
  ["Stay type", "Check in", "Check out", "Rooms"].forEach(n => resForm.elements[n].addEventListener("change", formChanged));
  // At most 2 guests in a room: more guests add a room; fewer rooms lower the guests
  resForm.elements.Guests.addEventListener("change", () => {
    const el = resForm.elements, g = Math.min(20, Math.max(1, Math.round(+el.Guests.value || 1)));
    el.Guests.value = g;
    if (g > 2 * Math.max(1, +el.Rooms.value || 1)) { el.Rooms.value = Math.ceil(g / 2); formChanged(); toast(L("At most 2 guests per room: rooms set to") + " " + el.Rooms.value); }
  });
  resForm.elements.Rooms.addEventListener("change", () => {
    const el = resForm.elements;
    if (+el.Guests.value > 2 * Math.max(1, +el.Rooms.value || 1)) el.Guests.value = 2 * Math.max(1, +el.Rooms.value || 1);
  });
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
    [...resForm.elements].forEach(el => { if (el.name && el.type !== "file") fields[el.name] = el.type === "checkbox" ? (el.checked ? "Yes" : "No") : el.value.trim(); });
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
    try { gotStaff(await api("listStaff")); } catch (err) { $("#staffList").innerHTML = `<p class="none error">${esc(err.message)}</p>`; }
  }
  // The roles the general manager may give (the server checks this too)
  const TEAM_ROLES = ["reception", "rooms", "kitchen", "butcher", "waiter", "barista", "cashier", "meatcashier", "inventory"];
  let customRoles = [];
  const roleLabel = s => (s.role === "none" ? L("No role (salary only)") : s.title || L(ROLE_NAMES[s.role] || s.role));
  const roleKeyName = k => { const c = customRoles.find(r => r.key === k); return c ? (I18N.lang() === "am" && c.am ? c.am : c.name) : L(ROLE_NAMES[k] || k); };
  const mayManage = s => isAdmin() || TEAM_ROLES.includes(s.role) || s.role === "none";
  // The roles this person may give: built-in (the manager: team roles only) and the roles of their own
  function roleOptions(selected) {
    const builtIn = Object.keys(ROLE_NAMES).filter(k => isAdmin() || TEAM_ROLES.includes(k));
    const own = customRoles.filter(r => isAdmin() || TEAM_ROLES.includes(r.base));
    return (selected ? "" : `<option value="" disabled selected>${esc(L("— Choose a role —"))}</option>`) +
      `<optgroup label="${esc(L("Not using the website"))}"><option value="none"${selected === "none" ? " selected" : ""}>${esc(L("No role: only on the staff list for salaries (no sign-in)"))}</option></optgroup>` +
      `<optgroup label="${esc(L("Roles"))}">${builtIn.map(k => `<option value="${k}"${k === selected ? " selected" : ""}>${esc(L(ROLE_NAMES[k]))}</option>`).join("")}</optgroup>` +
      (own.length ? `<optgroup label="${esc(L("Your own roles"))}">${own.map(r => `<option value="${esc(r.key)}"${r.key === selected ? " selected" : ""}>${esc(roleKeyName(r.key))} (${esc(L(ROLE_NAMES[r.base]))})</option>`).join("")}</optgroup>` : "");
  }
  async function staffBadge() {
    try { const d = await api("listStaff"); paintStaffBadge(d.staff || []); } catch (_) {}
  }
  function paintStaffBadge(list) {
    const n = list.filter(s => s.pending).length;
    $("#staffBadge").hidden = !n; $("#staffBadge").textContent = n;
  }
  function gotStaff(d) { staff = d.staff || []; customRoles = d.roles || []; paintStaffBadge(staff); renderStaff(); renderRoleBoard(); }

  // Team plan → Who does what: everybody grouped by their job; the menu beside a name changes the job at once
  function renderRoleBoard() {
    const el = $("#roleBoard");
    const people = staff.filter(s => s.active && !s.pending && !s.archived && !["admin", "owner"].includes(s.role) && s.user !== (session && session.user));
    if (!people.length) { el.innerHTML = `<p class="none">${L("No staff yet. Add them under Staff.")}</p>`; return; }
    const groups = {};
    people.forEach(s => { const k = s.custom || s.role; (groups[k] = groups[k] || []).push(s); });
    // in the order of the service: floor, bar, kitchen, butcher, cash, then the hotel and the store
    const order = ["manager", "waiter", "barista", "kitchen", "butcher", "cashier", "meatcashier", "reception", "rooms", "inventory"]
      .concat(Object.keys(ROLE_NAMES), customRoles.map(r => r.key));
    const keys = Object.keys(groups).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    el.innerHTML = keys.map(k => `<section class="card role-col"><h3>${esc(roleKeyName(k))} <span class="n">${groups[k].length}</span></h3><ul>` +
      groups[k].sort((a, b) => a.name.localeCompare(b.name)).map(s => `<li data-u="${esc(s.user)}"><span class="rp" translate="no">${esc(s.name)}</span>` +
        (mayManage(s) ? `<select data-role aria-label="${esc(L("Role"))}: ${esc(s.name)}">${roleOptions(s.custom || s.role)}</select>` : `<span class="sub small">${L("Only the admin changes this")}</span>`) + `</li>`).join("") +
      `</ul></section>`).join("");
    $$("#roleBoard [data-role]").forEach(sel => sel.addEventListener("change", async () => {
      const s = staff.find(x => x.user === sel.closest("[data-u]").dataset.u);
      sel.disabled = true;
      try {
        gotStaff(await api("saveStaff", { isNew: false, user: s.user, name: s.name, role: sel.value, email: s.email || "", phone: s.phone || "", password: "", active: true }));
        toast(`${s.name}: ${roleKeyName(sel.value)}`);
      } catch (err) { toast(err.message, true); sel.disabled = false; renderRoleBoard(); }
    }));
  }
  $$("#teamTabs [data-t]").forEach(b => b.addEventListener("click", () => {
    $$("#teamTabs [data-t]").forEach(x => x.classList.toggle("active", x === b));
    $("#teamTables").hidden = b.dataset.t !== "tables";
    $("#teamRoles").hidden = b.dataset.t !== "roles";
  }));
  $$("[data-goto]").forEach(b => b.addEventListener("click", () => {
    const d = b.closest("dialog"); if (d && d.open) d.close();
    openView(b.dataset.goto);
    if (b.closest("#staffRoleHint")) { const t = $("#teamTabs [data-t=roles]"); if (t) t.click(); }
  }));

  function renderStaff() {
    const regular = staff.filter(s => !s.pending && !s.archived), waiting = staff.filter(s => s.pending), gone = staff.filter(s => s.archived);
    // Waiting for approval
    $("#staffPending").hidden = !waiting.length;
    $("#staffPending").innerHTML = `<h3>🆕 ${L("Waiting for approval")} <span class="n">${waiting.length}</span></h3>` + waiting.map(s => `
      <div class="pend-row" data-u="${esc(s.user)}">
        <div><b translate="no">${esc(s.name)}</b> <span class="sub" translate="no">${esc(s.user)}</span><br>
          <span class="small" translate="no">${esc(s.email)}${s.phone ? " · " + esc(s.phone) : ""}</span><br>
          <span class="sub small">${L("Registered")} ${esc(s.registered)}${s.wantRole ? ` · ${L("asks to be")}: ${esc(roleKeyName(s.wantRole))}` : ""}</span></div>
        <label class="field inline"><span>${L("Role")}</span><select data-role>${roleOptions("")}</select></label>
        <label class="field inline"><span>${L("Monthly salary (ETB)")}</span><input data-salary type="number" min="0" step="1" inputmode="numeric" class="salary-in"></label>
        <div class="pend-acts"><button type="button" class="btn btn-small" data-approve>${L("Approve")}</button><button type="button" class="link danger" data-refuse>${L("Refuse")}</button></div>
      </div>`).join("");
    $$("#staffPending [data-approve]").forEach(b => b.addEventListener("click", async () => {
      const row = b.closest("[data-u]");
      b.disabled = true;
      const salary = row.querySelector("[data-salary]").value, roleSel = row.querySelector("[data-role]");
      if (!roleSel.value) { toast(L("Choose their role first."), true); roleSel.focus(); b.disabled = false; return; }
      if (!isAdmin() && !(+salary > 0)) { toast(L("Write the monthly salary (ETB)."), true); row.querySelector("[data-salary]").focus(); b.disabled = false; return; }
      try { gotStaff(await api("approveStaff", { user: row.dataset.u, role: row.querySelector("[data-role]").value, salary })); toast(L("Approved. They can sign in now.")); }
      catch (err) { toast(err.message, true); b.disabled = false; }
    }));
    $$("#staffPending [data-refuse]").forEach(b => b.addEventListener("click", async () => {
      const row = b.closest("[data-u]");
      if (!confirm(L("Refuse this registration? It is deleted."))) return;
      try { gotStaff(await api("refuseStaff", { user: row.dataset.u })); } catch (err) { toast(err.message, true); }
    }));

    // Regular list
    $("#staffList").innerHTML = `<table><thead><tr><th>${L("Name")}</th><th>${L("User name")}</th><th>${L("Role")}</th><th class="num">${L("Salary")}</th><th>${L("Email")}</th><th>${L("Status")}</th><th></th></tr></thead><tbody>
      <tr><td>Admin</td><td>admin</td><td>Admin</td><td></td><td></td><td>${L("Active")}</td><td class="none">Password: ADMIN_PASSWORD in the Apps Script</td></tr>
      ${regular.map(s => `<tr${s.active ? "" : ' class="off"'}><td translate="no">${esc(s.name)}</td><td translate="no">${s.role === "none" ? `<span class="sub">${L("no sign-in")}</span>` : esc(s.user)}</td><td>${esc(roleLabel(s))}</td>
        <td class="num">${s.salary ? fmt(s.salary) : ["owner"].includes(s.role) ? "" : `<span class="warn-text small">${L("not set")}</span>`}</td>
        <td class="small" translate="no">${s.email ? esc(s.email) : `<span class="sub">–</span>`}</td>
        <td><span class="pill ${s.active ? "st-active" : "st-blocked"}">${L(s.role === "none" ? (s.active ? "On the payroll" : "Not paid") : s.active ? "Active" : "Deactivated")}</span></td>
        <td class="staff-acts">${mayManage(s) ? s.role === "none" ? `<button type="button" class="link" data-user="${esc(s.user)}">${L("Edit")}</button>` : `<button type="button" class="btn btn-small ${s.active ? "btn-ghost" : ""}" data-toggle="${esc(s.user)}">${L(s.active ? "Deactivate" : "Activate")}</button>
          <button type="button" class="link" data-user="${esc(s.user)}">${L("Edit")}</button>` : ""}</td></tr>`).join("")}
      </tbody></table>${regular.length ? "" : `<p class="none">${L("No staff accounts yet. Press “+ Add a staff member”.")}</p>`}`;
    $$("#staffList [data-user]").forEach(b => b.addEventListener("click", () => openStaff(staff.find(s => s.user === b.dataset.user))));
    $$("#staffList [data-toggle]").forEach(b => b.addEventListener("click", async () => {
      const s = staff.find(x => x.user === b.dataset.toggle), on = !s.active;
      if (!on && !confirm(`${L("Deactivate this account? They are signed out and can no longer sign in until you activate it again.")} (${s.name})`)) return;
      b.disabled = true;
      try {
        gotStaff(await api("setStaffActive", { user: s.user, active: on }));
        toast(`${s.name}: ${L(on ? "can sign in again." : "deactivated.")}`);
      } catch (err) { toast(err.message, true); b.disabled = false; }
    }));

    // Roles of their own
    $("#staffRoles").hidden = !customRoles.length;
    $("#staffRoles").innerHTML = `<h3>${L("Your own roles")}</h3><div class="role-chips">` + customRoles.map(r => {
      const n = staff.filter(s => s.custom === r.key && !s.archived).length;
      return `<button type="button" class="role-chip" data-key="${esc(r.key)}"${isAdmin() || TEAM_ROLES.includes(r.base) ? "" : " disabled"}><b>${esc(roleKeyName(r.key))}</b>
        <span class="sub small">${L("works like")} ${[r.base].concat(r.also || []).map(k => esc(L(ROLE_NAMES[k]))).join(" + ")} · ${n} ${L(n === 1 ? "person" : "people")}</span></button>`;
    }).join("") + `</div>`;
    $$("#staffRoles [data-key]").forEach(b => b.addEventListener("click", () => openRole(customRoles.find(r => r.key === b.dataset.key))));

    // Archive: people who left or were fired
    $("#staffArchive").hidden = !gone.length;
    $("#staffArchive summary").textContent = `${L("Archive: people who left")} (${gone.length})`;
    $("#staffArchiveList").innerHTML = `<table><thead><tr><th>${L("Name")}</th><th>${L("User name")}</th><th>${L("Role")}</th><th>${L("Left on")}</th><th>${L("Note")}</th><th></th></tr></thead><tbody>` +
      gone.sort((a, b) => b.archivedAt.localeCompare(a.archivedAt)).map(s => `<tr><td translate="no">${esc(s.name)}</td><td translate="no">${esc(s.user)}</td><td>${esc(roleLabel(s))}</td>
        <td>${esc(s.archivedAt)}<br><span class="sub small" translate="no">${esc(s.archivedBy)}</span></td><td data-tr>${esc(s.archiveNote)}</td>
        <td class="staff-acts">${mayManage(s) ? `<button type="button" class="btn btn-ghost btn-small" data-restore="${esc(s.user)}">${L("Bring back")}</button>` : ""}</td></tr>`).join("") + `</tbody></table>`;
    $$("#staffArchiveList [data-restore]").forEach(b => b.addEventListener("click", async () => {
      const s = staff.find(x => x.user === b.dataset.restore);
      if (!confirm(`${L("Bring back this person? Their account becomes active again with the same user name and password.")} (${s.name})`)) return;
      try { gotStaff(await api("restoreStaff", { user: s.user })); toast(`${s.name}: ${L("back on the staff list.")}`); } catch (err) { toast(err.message, true); }
    }));
  }
  const staffForm = $("#staffForm");
  $("#addStaffBtn").addEventListener("click", () => openStaff(null));
  function openStaff(s) {
    staffEditing = s;
    staffForm.reset();
    $("#staffMsg").textContent = "";
    $("#staffTitle").textContent = s ? `${L("Edit")}: ${s.name}` : L("Add a staff member");
    $("#pwLabel").textContent = L(s ? "New password (leave empty to keep the current one)" : "Password (at least 8 characters)");
    staffForm.elements.role.innerHTML = roleOptions(s ? s.custom || s.role : "");
    const jobElsewhere = !!s && session.role === "manager";
    staffForm.elements.role.disabled = jobElsewhere;
    $("#staffRoleHint").hidden = !jobElsewhere;
    staffForm.elements.user.readOnly = !!s;
    if (s) { staffForm.elements.name.value = s.name; staffForm.elements.user.value = s.user; staffForm.elements.email.value = s.email; staffForm.elements.phone.value = s.phone; staffForm.elements.active.checked = s.active; }
    staffForm.elements.salary.value = s && s.salary ? s.salary : "";
    noRoleFields();
    staffForm.elements.hired.value = s && s.hired ? s.hired : new Date().toISOString().slice(0, 10);
    $("#staffArchiveBtn").hidden = !s || s.user === session.user;
    $("#staffModal").showModal();
  }
  // No role: only the name, phone, salary and start date; no user name, email or password
  function noRoleFields() {
    const none = staffForm.elements.role.value === "none", f = staffForm.elements;
    [f.user, f.email, f.password, f.active].forEach(x => { x.closest("label").hidden = none; });
    $("#staffNoRole").hidden = !none;
  }
  staffForm.elements.role.addEventListener("change", noRoleFields);
  staffForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = staffForm.elements;
    try {
      if (!f.role.value) { $("#staffMsg").textContent = L("Choose their role first."); f.role.focus(); return; }
      if (!staffEditing && !isAdmin() && !(+f.salary.value > 0)) { $("#staffMsg").textContent = L("Write the monthly salary (ETB)."); f.salary.focus(); return; }
      gotStaff(await api("saveStaff", { isNew: !staffEditing, user: f.user.value, name: f.name.value, role: f.role.value, email: f.email.value, phone: f.phone.value, password: f.password.value, active: f.active.checked,
        salary: f.salary.value, hired: f.hired.value }));
      $("#staffModal").close();
      if (f.role.value === "none") { toast(staffEditing ? L("Saved.") : `${f.name.value}: ${L("added to the staff list for salaries. No sign-in.")}`); return; }
      toast(staffEditing ? L("Saved.") : `${L("Account created.")} ${f.name.value} ${L("can now sign in as")} “${f.user.value.trim().toLowerCase()}”.`);
    } catch (err) {
      $("#staffMsg").textContent = err.message;
    }
  });
  $("#staffArchiveBtn").addEventListener("click", async () => {
    const s = staffEditing;
    const note = prompt(`${L("Move to the archive: they can no longer sign in and leave the staff list. Nothing is deleted. Why? (optional, e.g. left, fired)")} (${s.name})`, "");
    if (note === null) return;
    try {
      gotStaff(await api("archiveStaff", { user: s.user, note }));
      $("#staffModal").close();
      toast(`${s.name}: ${L("moved to the archive.")}`);
    } catch (err) { $("#staffMsg").textContent = err.message; }
  });

  // Roles of their own
  let roleEditing = null;
  const roleForm = $("#roleForm");
  $("#addRoleBtn").addEventListener("click", () => openRole(null));
  function openRole(r) {
    roleEditing = r;
    roleForm.reset();
    $("#roleMsg").textContent = "";
    $("#roleTitle").textContent = L(r ? "Change the role" : "New role");
    roleForm.elements.base.innerHTML = Object.keys(ROLE_NAMES).filter(k => k !== "admin" && (isAdmin() || TEAM_ROLES.includes(k)))
      .map(k => `<option value="${k}">${esc(L(ROLE_NAMES[k]))}</option>`).join("");
    if (r) { roleForm.elements.name.value = r.name; roleForm.elements.am.value = r.am || ""; roleForm.elements.base.value = r.base; }
    paintAlso(r ? r.also || [] : []);
    $("#roleDelete").hidden = !r;
    $("#roleModal").showModal();
    roleForm.elements.name.focus();
  }
  // Also the screens of: more roles in one (e.g. Barista + Finance officer); the person switches between them at the top
  function paintAlso(on) {
    const base = roleForm.elements.base.value;
    const keep = new Set(on || $$("#roleAlso input:checked").map(x => x.value));
    $("#roleAlso").innerHTML = Object.keys(ROLE_NAMES).filter(k => k !== "admin" && k !== base && (isAdmin() || TEAM_ROLES.includes(k)))
      .map(k => `<label class="check"><input type="checkbox" value="${k}"${keep.has(k) ? " checked" : ""}> ${esc(L(ROLE_NAMES[k]))}</label>`).join("");
  }
  roleForm.elements.base.addEventListener("change", () => paintAlso(null));
  roleForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = roleForm.elements;
    try {
      gotStaff(await api("saveRole", { key: roleEditing ? roleEditing.key : "", name: f.name.value, am: f.am.value, base: f.base.value, also: $$("#roleAlso input:checked").map(x => x.value) }));
      $("#roleModal").close();
      toast(L("Saved. You can give this role to staff now."));
    } catch (err) { $("#roleMsg").textContent = err.message; }
  });
  $("#roleDelete").addEventListener("click", async () => {
    if (!confirm(L("Delete this role?"))) return;
    try { gotStaff(await api("deleteRole", { key: roleEditing.key })); $("#roleModal").close(); } catch (err) { $("#roleMsg").textContent = err.message; }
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
    const cancel = isAdmin() && ["Preparing", "Ready", "Out for delivery"].includes(o.Status) ? `<button type="button" class="link danger" data-fst="Cancelled">${L("Cancel order")}</button>` : "";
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

  $("#onlineToggle").addEventListener("click", async () => {
    const on = !(food.settings || {}).open;
    if (!on && !confirm(L("Turn off online food orders? Customers will not be able to order on the website until you turn them on again."))) return;
    const b = $("#onlineToggle");
    b.disabled = true;
    try {
      food.settings = (await api("setFoodOpen", { open: on })).settings;
      toast(L(on ? "Online food orders are ON" : "Online food orders are OFF"));
      renderFood();
    } catch (err) { toast(err.message, true); }
    b.disabled = false;
  });

  function renderFood() {
    const s = food.settings || {};
    $("#kitchenClosed").hidden = !!s.open || isAdmin(); // the admin has the switch instead
    $("#onlineSwitch").classList.toggle("on", !!s.open);
    $("#onlineState").innerHTML = s.open ? `<b>${L("Online food orders are ON")}</b> · ${L("customers can order on the website")}`
      : `<b>${L("Online food orders are OFF")}</b> · ${L("customers cannot order on the website")}`;
    $("#onlineToggle").textContent = L(s.open ? "Turn off" : "Turn on");
    $("#onlineToggle").classList.toggle("btn-ghost", !!s.open);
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
        <td>${isAdmin() && o.Status === "Completed" ? `<button type="button" class="link danger small" data-code="${esc(o.Code)}" data-fst="Cancelled">${L("Cancel order")}</button>` : ""}</td></tr>`).join("") + `</tbody></table></div>` : `<p class="none">${L("Nothing yet today.")}</p>`;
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
  // signed in already (page reloaded): start once every page script (finance, store, floor…) is listening
  if (session && session.token) { if (document.readyState === "loading") addEventListener("DOMContentLoaded", () => showApp()); else showApp(); }
})();
