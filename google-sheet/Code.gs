/**
 * Selam Village — booking forms → Google Sheet + email notification
 *
 * Paste this whole file into the Google Sheet's Extensions → Apps Script editor,
 * then Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).
 * Full steps: google-sheet/SETUP.md
 *
 * It also powers the admin page (admin.html): visitor counts, orders, and the menu editor.
 * The admin password is NOT in this file (it is public on GitHub): set it in
 * Project Settings → Script properties → ADMIN_PASSWORD.
 */

// Who gets the notification emails. Leave empty to use the Google account that owns this sheet.
// To notify several people, separate addresses with commas: "a@gmail.com,b@gmail.com"
const NOTIFY_EMAIL = "info@selamvillage.com";

// Send the customer an automatic "we received your request" email (true / false)
const SEND_CONFIRMATION = true;
const BUSINESS_PHONE = "+251 95 831 2525";

const SHEET_NAMES = {
  Catering: "Event & catering bookings",
  Meat: "Meat supply requests",
  Rooms: "Room reservations",
};

function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: "Bad request" }); }
  if (e.parameter && e.parameter.action === "telebirrNotify") return telebirrNotify_(data); // telebirr payment callback
  if (data.action === "visit") return logVisit_(data);
  if (data.action) return admin_(data);
  if (data.form === "Rooms") return webReservation_(data);
  if (data.form === "Review") {
    try { return json_(webReview_(data)); } catch (err) {
      if (!/^REVIEW_/.test(err.message)) console.error(err); // REVIEW_…: the guest's typing, not a fault
      return json_({ ok: false, error: String(err.message || err) });
    }
  }
  if (data.form === "Food") {
    try { return json_(webFoodOrder_(data)); } catch (err) { console.error(err); return json_({ ok: false, error: String(err.message || err) }); }
  }
  return saveBooking_(data);
}

function saveBooking_(data) {
  const lock = LockService.getScriptLock();
  lock.tryLock(10000);
  try {
    if (data.website) return json_({ ok: true }); // spam trap filled in → ignore silently

    const fields = Array.isArray(data.fields) ? data.fields : [];
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheetName = SHEET_NAMES[data.form] || "Other requests";
    const sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);

    // Header row: Received, Status, then one column per form field (added automatically)
    let headers = sheet.getLastRow() > 0
      ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].filter(String)
      : [];
    if (headers.length === 0) headers = ["Received", "Status"];
    fields.forEach(([label]) => { if (!headers.includes(label)) headers.push(label); });
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
    sheet.setFrozenRows(1);

    const valueOf = label => { const f = fields.find(x => x[0] === label); return f ? f[1] : ""; };
    const row = headers.map(h => h === "Received" ? new Date() : h === "Status" ? "New" : text_(valueOf(h)));
    sheet.appendRow(row);

    // Email notification
    const to = NOTIFY_EMAIL || Session.getEffectiveUser().getEmail();
    const kind = data.form === "Rooms" ? "room booking" : data.form === "Meat" ? "meat supply request" : "event / catering booking";
    const subject = "New " + kind + (data.summary ? ": " + data.summary : "");
    const body = "A new " + kind + " was sent from the Selam Village website.\n\n" +
      fields.map(([k, v]) => k + ": " + v).join("\n") +
      "\n\nAll bookings: " + ss.getUrl() + "#gid=" + sheet.getSheetId();
    const options = { to: to, subject: subject, body: body, name: "Selam Village website" };
    const customerEmail = valueOf("Email");
    if (customerEmail && /@/.test(customerEmail)) options.replyTo = customerEmail;
    MailApp.sendEmail(options);

    // Confirmation email to the customer
    if (SEND_CONFIRMATION && customerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      try { sendConfirmation_(data, fields, customerEmail, to); } catch (err) { console.error(err); }
    }

    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Lets you open the web-app URL in a browser to check it is running
// ?action=menu gives the menu shown on menu.html
// ?action=rooms gives prices and free rooms for rooms.html; ?action=booking gives a booking's status for booking.html
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === "menu") return json_(publicMenu_());
  if (p.action === "rooms") return json_(publicRooms_(p));
  if (p.action === "booking") return json_(bookingStatus_(p.code));
  if (p.action === "order") return json_(foodOrderStatus_(p.code));
  if (p.action === "reviews") return json_(publicReviews_());
  if (p.action === "unsubscribe") return promoUnsubscribe_(p); // the link at the bottom of a promotional email (Promo.gs)
  return json_({ ok: true, message: "Selam Village booking endpoint is running." });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// "We received your request" email to the customer, in the language they used on the website
function sendConfirmation_(data, fields, customerEmail, replyTo) {
  const am = data.lang === "am";
  const rooms = data.form === "Rooms";
  const meat = data.form === "Meat";
  const name = (fields.find(f => f[0] === "Name") || [, ""])[1];
  const shown = Array.isArray(data.shown) && data.shown.length
    ? data.shown
    : fields.filter(f => f[0] !== "Language" && f[1] && f[1] !== "-");

  const T = am ? {
    subject: rooms ? "ሰላም ቪሌጅ፤ የክፍል ጥያቄዎ ደርሶናል" : meat ? "ሰላም ቪሌጅ፤ የሥጋ አቅርቦት ጥያቄዎ ደርሶናል" : "ሰላም ቪሌጅ፤ የዝግጅት ጥያቄዎ ደርሶናል",
    hello: "ጤና ይስጥልኝ " + name + "፣",
    intro: meat ? "ሰላም ቪሌጅን ስለመረጡ እናመሰግናለን። ጥያቄዎ ደርሶናል። ዋጋና የማድረሻ ዕቅድ ይዘን በቅርቡ እንደውልልዎታለን።" : rooms ? "ሰላም ቪሌጅን ስለመረጡ እናመሰግናለን። ጥያቄዎ ደርሶናል። እባክዎ ማረጋገጫችንን ይጠብቁ። ክፍልዎ ሲረጋገጥ የቦታ ማስያዣ QR ኮድዎን በኢሜይል እንልክልዎታለን።" : "ሰላም ቪሌጅን ስለመረጡ እናመሰግናለን። ጥያቄዎ ደርሶናል። እባክዎ ማረጋገጫችንን ይጠብቁ።",
    note: meat ? "ማሳሰቢያ፤ ይህ ኢሜይል ጥያቄዎ እንደደረሰን ብቻ ያሳያል። ትዕዛዙ የሚረጋገጠው በስልክ ስናረጋግጥልዎ ነው።" : "ማሳሰቢያ፤ ይህ ኢሜይል ጥያቄዎ እንደደረሰን ብቻ ያሳያል። ቦታ የሚያዘው ማረጋገጫችንን ሲቀበሉ ነው።",
    details: "የላኩልን መረጃ",
    contact: "ለማንኛውም ጥያቄ ይደውሉልን፤ " + BUSINESS_PHONE,
    address: "ጊዮርጊስ፣ ከውቤ በረሃ አፓርትመንት አጠገብ፣ አዲስ አበባ",
    bye: "ከሰላምታ ጋር፣\nሰላም ቪሌጅ",
  } : {
    subject: rooms ? "Selam Village: we received your room request" : meat ? "Selam Village: we received your meat supply request" : "Selam Village: we received your event request",
    hello: "Dear " + name + ",",
    intro: meat ? "Thank you for choosing Selam Village. We have received your request and will call you shortly with a quote and a delivery plan." : rooms ? "Thank you for choosing Selam Village. We have received your request. Please wait for our confirmation. Once your room is confirmed, we will email you your booking QR code." : "Thank you for choosing Selam Village. We have received your request. Please wait for our confirmation.",
    note: meat ? "Please note: this email confirms that we received your request. Your order is confirmed once we call you." : "Please note: this email confirms that we received your request. Your booking is confirmed only once you receive our confirmation.",
    details: "Your request",
    contact: "Questions? Call us on " + BUSINESS_PHONE,
    address: "Giorgis, next to Wube Berha Apartment, Addis Ababa",
    bye: "Warm regards,\nSelam Village",
  };

  const esc = v => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rows = shown.map(([k, v]) =>
    '<tr><td style="padding:8px 12px 8px 0;color:#666;vertical-align:top;white-space:nowrap">' + esc(k) +
    '</td><td style="padding:8px 0;color:#1b1b1b">' + esc(v).replace(/\n/g, "<br>") + "</td></tr>").join("");
  const html =
    '<div style="font-family:Arial,\'Noto Sans Ethiopic\',sans-serif;max-width:560px;margin:0 auto;color:#1b1b1b">' +
    '<div style="background:#8a0303;color:#fff;padding:20px 24px;font-size:20px;font-weight:bold">' + (am ? "ሰላም ቪሌጅ" : "Selam Village") + "</div>" +
    '<div style="padding:24px;border:1px solid #e5e5e5;border-top:0">' +
    "<p>" + esc(T.hello) + "</p><p>" + esc(T.intro) + "</p>" +
    '<h3 style="margin:24px 0 8px;font-size:16px;color:#8a0303">' + esc(T.details) + "</h3>" +
    '<table style="border-collapse:collapse;font-size:14px;width:100%">' + rows + "</table>" +
    '<p style="margin-top:24px;padding:12px;background:#f7e8e8;font-size:13px">' + esc(T.note) + "</p>" +
    "<p>" + esc(T.contact) + "<br>" + esc(T.address) + "</p>" +
    "<p>" + esc(T.bye).replace(/\n/g, "<br>") + "</p></div></div>";
  const body = [T.hello, "", T.intro, "", T.details + ":", ...shown.map(([k, v]) => k + ": " + v), "",
    T.note, "", T.contact, T.address, "", T.bye].join("\n");

  MailApp.sendEmail({
    to: customerEmail, subject: T.subject, body: body, htmlBody: html,
    name: am ? "ሰላም ቪሌጅ" : "Selam Village", replyTo: replyTo,
  });
}

/* ======================================================================
 * Visitor counting
 * Each page view on the website sends: page, a random visitor id kept in the visitor's browser
 * (no name, no IP address, no cookies), language, where they came from and phone/computer.
 * ==================================================================== */
const VISITS_SHEET = "Visits";
const VISIT_HEADERS = ["Time", "Page", "Visitor", "New visitor", "Language", "Came from", "Device"];

function logVisit_(data) {
  const clip = (v, n) => safe_(String(v == null ? "" : v).slice(0, n));
  const sheet = sheet_(VISITS_SHEET, VISIT_HEADERS);
  sheet.appendRow([
    new Date(),
    clip(data.page, 80) || "index.html",
    clip(data.vid, 40),
    data.isNew ? "Yes" : "No",
    data.lang === "am" ? "Amharic" : "English",
    clip(data.ref, 120),
    data.device === "Mobile" ? "Mobile" : "Computer",
  ]);
  return json_({ ok: true });
}

/* ======================================================================
 * Admin page (admin.html)
 * ==================================================================== */
const MENU_SHEET = "Menu";
const MENU_HEADERS = ["Category", "Name (English)", "Name (Amharic)", "Description (English)", "Description (Amharic)", "Tag", "Photo", "Show",
  "ID", "Price", "Order online", "Station", "By kg", "Meat", "Stock item", "Stock per serving", "Recipe"];
const MENU_CATEGORIES = ["meat", "vegetarian", "vegan", "bar"];
const COOKED_ = "butcher+kitchen"; // "Made at" for tibs: the butcher cuts, the kitchen cooks
const MENU_TAGS = ["", "signature", "chef", "spicy", "special", "share", "vegetarian", "vegan", "ritual"];

// Actions only the owner may use; everything else is open to every signed-in staff member
// What each role may do. The owner may do everything.
const ROLE_ACTIONS = {
  // Reception: rooms, kitchen and website orders
  reception: ["me", "orders", "setStatus", "listRes", "saveRes", "setResStatus", "refuseRes", "sendQr", "getDoc", "freeRooms", "approveRes", "translate",
    "listFood", "setFoodStatus", "setSoldOut", "listReviews", "setReview"],
  // Rooms coordinator: free rooms, reservations, check-in / check-out (by name or QR code)
  rooms: ["me", "listRes", "saveRes", "setResStatus", "refuseRes", "sendQr", "getDoc", "freeRooms", "approveRes", "translate"],
  // Kitchen coordinator: receives the online food orders, marks dishes "finished today"
  kitchen: ["me", "listFood", "setFoodStatus", "setSoldOut", "translate"],
  // Butcher: receives the meat supply requests, with everything the customer filled in (and nothing else),
  // and cuts the butcher dishes ordered at the tables (raw meat, tibs)
  butcher: ["me", "orders", "setStatus", "translate", "listTable", "setStation", "listBreaks", "reportBreak", "listDispatch", "dispatchBulk"],
  // Waiter: takes orders at the tables, marks dishes served (Floor.gs)
  waiter: ["me", "floorMenu", "listTable", "placeTable", "moveTicket", "setStation", "cancelTable", "tablePayStart", "tablePayStatus", "listBreaks", "reportBreak", "joinTables", "splitTable"],
  // Barista: the bar's orders, and the bar stock (deliveries, counts)
  barista: ["me", "listTable", "setStation", "listStock", "stockCount", "listStore", "requestStock", "receiveRequest", "cancelRequest", "listBreaks", "reportBreak"],
  // Inventory (store keeper): registers deliveries into the store, supplies the bar's and the kitchen's requests, counts the store
  inventory: ["me", "listStock", "listStore", "saveStockItem", "stockIn", "stockCount", "supplyRequest", "cancelRequest", "listPOs", "savePO", "setPOStatus", "receivePO", "refillForecast"],
  // Cashier: takes payment for everything except the butcher dishes
  cashier: ["me", "listTable", "payTable", "joinTables", "splitTable"],
  // Butcher cashier: takes payment for the butcher dishes (raw meat, tibs)
  meatcashier: ["me", "listTable", "payTable", "floorMenu", "placeTable", "moveTicket", "joinTables", "splitTable", "listBulk", "saveBulk", "cancelBulk", "payBulk", "saveMeatCustomer", "deleteMeatCustomer", "listDispatch", "dispatchBulk", "editBulk"],
  // General manager: sees every role's screen (read only) and the staff KPIs, but no money: prices, totals,
  // payments and buying prices are taken out of every answer (noMoney_)
  manager: ["me", "report", "kpis", "insights", "listTable", "listRes", "listFood", "listStock", "listStore", "orders", "translate",
    // …and runs the team: staff accounts for the operational roles, and the holiday planner
    "listStaff", "saveStaff", "setStaffActive", "approveStaff", "refuseStaff", "archiveStaff", "restoreStaff", "saveRole", "deleteRole", "listLeave", "saveLeave", "deleteLeave", "getLayout", "saveLayout", "saveAssign", "listDishes", "saveDish", "listReviews", "setReview", "listOffers", "listBreaks", "refillForecast", "countAlerts"],
  // Owner: sees how things are going (money included), the KPIs and what to improve per department; changes nothing
  // Finance officer: the company's money, taxes, stock losses, what is owed both ways; writes expenses and bills to pay
  finance: ["me", "translate", "finance", "saveFinSettings", "saveBill", "payBill", "deleteBill", "listExpenses", "saveExpense", "deleteExpense", "profit", "listSalaries", "countAlerts"],
  owner: ["me", "report", "profit", "finance", "translate", "orders", "listOffers", "checkOffer", "listMeatBuys", "saveMeatBuy", "deleteMeatBuy", "buyPlan", "saveOxYield", "listSalaries", "markSalary", "countAlerts"],
};
ROLE_ACTIONS.kitchen.push("listTable", "setStation", "listStock", "stockCount", "listStore", "requestStock", "receiveRequest", "cancelRequest", "listBreaks", "reportBreak");
// admin: everything, including setup (menu, staff, settings). It was called "owner" before; "owner" is now the view-only role.
const ROLES = ["admin", "owner", "manager", "finance", "reception", "rooms", "kitchen", "butcher", "waiter", "barista", "cashier", "meatcashier", "inventory"];
// The roles the general manager may give to staff (not admin, owner or manager)
const TEAM_ROLES = ["reception", "rooms", "kitchen", "butcher", "waiter", "barista", "cashier", "meatcashier", "inventory"];
// Which website request sheets each role sees on the Orders page (the owner and reception see all)
const ORDER_KINDS = { butcher: ["Meat"] };

function admin_(data) {
  try {
    if (data.action === "login") return json_(Object.assign({ ok: true }, login_(data)));
    // Without signing in: a new employee registers; anyone can ask for a password reset link by email
    if (data.action === "register") { register_(data); return json_({ ok: true }); }
    if (data.action === "publicRoles") return json_({ ok: true, roles: customRoles_().filter(r => TEAM_ROLES.indexOf(r.base) >= 0).map(r => ({ key: r.key, name: r.name, am: r.am })) });
    if (data.action === "forgotPassword") { forgotPassword_(data); return json_({ ok: true }); }
    if (data.action === "resetPassword") return json_(Object.assign({ ok: true }, resetPassword_(data)));
    const who = session_(data.token);
    // a combined role works in one of its parts at a time: the page says which, and only a part the person has counts
    if (data.as && who.role !== "admin" && (who.roles || []).indexOf(String(data.as)) >= 0) who.role = String(data.as);
    const out_ = obj => json_(who.role === "manager" ? noMoney_(obj) : obj);
    if (who.role !== "admin" && (ROLE_ACTIONS[who.role] || []).indexOf(data.action) < 0) throw new Error("NOT_ALLOWED");
    if (who.role === "manager" && managerBlocked_(data.action)) throw new Error("NOT_ALLOWED"); // a part the admin turned off
    if (who.role !== "admin" && data.action !== "me" && roleAllOff_(who.role)) throw new Error("ROLE_OFF"); // the whole role is switched off
    switch (data.action) {
      case "me": return out_({ ok: true, name: who.name, role: who.role, roles: who.roles || [who.role], user: who.user, title: who.title || "", offViews: who.role === "admin" ? [] : roleOffViews_(who.role), roleOff: roleAllOff_(who.role) });
      case "dashboard": return out_(Object.assign({ ok: true }, dashboard_(data.days)));
      case "orders": return out_({ ok: true, orders: orders_(who), roomApps: ORDER_KINDS[who.role] ? 0 : roomAppsWaiting_(), sheetUrl: ORDER_KINDS[who.role] ? "" : SpreadsheetApp.getActiveSpreadsheet().getUrl() });
      case "setStatus": setStatus_(data, who); return out_({ ok: true });
      case "getMenu": return out_(Object.assign({ ok: true }, readMenu_(false)));
      case "saveMenu": saveMenu_(data); return out_({ ok: true });
      case "upload": return out_({ ok: true, url: upload_(data) });
      case "listRes": return out_(Object.assign({ ok: true, reservations: listRes_() }, roomInfo_()));
      case "saveRes": return out_({ ok: true, reservation: saveRes_(data, who) });
      case "setResStatus": return out_(Object.assign({ ok: true }, setResStatus_(data, who)));
      case "approveRes": return out_(Object.assign({ ok: true }, approveRes_(data, who)));
      case "refuseRes": return out_(Object.assign({ ok: true }, refuseRes_(data, who)));
      case "sendQr": return out_({ ok: true, emailed: sendQr_(data, who) });
      case "getDoc": return out_(Object.assign({ ok: true }, getDoc_(data)));
      case "getPayment": return out_({ ok: true, payment: telebirrSettings_(), food: foodSettings_(), prices: pricesShown_() });
      case "setPricesShown": return out_({ ok: true, prices: setPricesShown_(data) });
      case "savePayment": return out_({ ok: true, payment: saveTelebirr_(data) });
      case "testPayment": return out_({ ok: true, payment: testTelebirr_() });
      case "setPaymentOn": return out_({ ok: true, payment: setTelebirrOn_(!!data.on) });
      case "translate": return out_({ ok: true, texts: translate_(data) });
      case "listFood": return out_(Object.assign({ ok: true }, listFood_()));
      case "setFoodStatus": return out_({ ok: true, order: setFoodStatus_(data, who) });
      case "setSoldOut": setSoldOut_(data); return out_(Object.assign({ ok: true }, listFood_()));
      case "saveFoodSettings": saveFoodSettings_(data); return out_({ ok: true, settings: foodSettings_() });
      // One tap on the Kitchen screen: online food orders on or off (everything else stays as it is)
      case "setFoodOpen": {
        const fs = foodSettings_(); fs.open = !!data.open; delete fs.payOnline;
        PropertiesService.getScriptProperties().setProperty("FOOD_SETTINGS", JSON.stringify(fs));
        CacheService.getScriptCache().remove("menu");
        return out_({ ok: true, settings: foodSettings_() });
      }
      case "freeRooms": return out_({ ok: true, rooms: freeRoomNumbers_(data) });
      case "saveRoomSettings": saveRoomSettings_(data); return out_(Object.assign({ ok: true }, roomInfo_()));
      case "listStaff": return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      case "saveStaff": saveStaff_(data, who); return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      case "setStaffActive": setStaffActive_(data, who); return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      case "approveStaff": approveStaff_(data, who); return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      case "refuseStaff": refuseStaff_(data, who); return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      case "archiveStaff": archiveStaff_(data, who, true); return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      case "restoreStaff": archiveStaff_(data, who, false); return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      case "saveRole": saveRole_(data, who); return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      case "deleteRole": deleteRole_(data, who); return out_({ ok: true, staff: publicStaff_(), roles: customRoles_() });
      // Promotional emails to customers (Promo.gs): admin only (not in any role's list)
      case "promoList": return out_(Object.assign({ ok: true }, promoList_()));
      case "promoTest": return out_(Object.assign({ ok: true }, promoTest_(data, who)));
      case "promoSend": return out_(Object.assign({ ok: true }, promoSend_(data, who)));
      case "listReviews": return out_({ ok: true, reviews: listReviews_() });
      case "setReview": setReview_(data, who); return out_({ ok: true, reviews: listReviews_() });
      default: {
        const r = floorAction_(data, who); // Floor.gs: waiters, stations, cashiers, stock
        return out_(r ? Object.assign({ ok: true }, r) : { ok: false, error: "Unknown action" });
      }
    }
  } catch (err) {
    return json_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

// The general manager sees how the work goes, not the money: amounts are removed from everything sent to them
const MONEY_KEYS = ["price", "sum", "Price", "Paid", "Total", "Subtotal", "Delivery fee", "Main total", "Butcher total", "Main paid", "Butcher paid",
  "buyPrice", "prices", "priceDay", "priceNight", "total", "value", "sheetUrl", "Payment ref", "amount", "Main VAT", "Butcher VAT", "payLog", "Pay log"];
function noMoney_(v) {
  if (Array.isArray(v)) return v.map(noMoney_);
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const o = {};
    Object.keys(v).forEach(k => {
      if (MONEY_KEYS.indexOf(k) >= 0) return;
      o[k] = k === "History" || k === "Items" ? String(v[k]).replace(/[\d.,]+ ETB/g, "…") : noMoney_(v[k]);
    });
    return o;
  }
  return v;
}

/* ---------- Staff accounts & sign in ----------
 * The admin signs in with user name "admin" and the ADMIN_PASSWORD script property ("owner" still works: that was its name before).
 * The owner creates the other staff accounts on the admin page (Staff). They are kept in the
 * script properties (not in the sheet), with salted password hashes only. */
function staffList_() {
  const props = PropertiesService.getScriptProperties();
  let list = [];
  try { list = JSON.parse(props.getProperty("STAFF") || "[]"); } catch (err) { return []; }
  // Once: accounts made as "Owner: everything" before the rename become admin accounts
  if (props.getProperty("STAFF_ROLES_V2") !== "1") {
    list.forEach(s => { if (s.role === "owner") s.role = "admin"; });
    props.setProperty("STAFF", JSON.stringify(list));
    props.setProperty("STAFF_ROLES_V2", "1");
  }
  return list;
}
// role: what the person can do (a built-in role); custom: the manager's own role name for it, if any.
// Archived (left or fired) and waiting-for-approval accounts are not active, so no work screen lists them.
function publicStaff_() {
  const roles = customRoles_();
  return staffList_().map(s => {
    const c = s.custom ? roles.filter(r => r.key === s.custom)[0] : null;
    return { user: s.user, name: s.name, role: s.role, custom: c ? c.key : "", title: c ? c.name : "", active: s.active !== false && !s.archived && !s.pending,
      email: s.email || "", phone: s.phone || "", pending: !!s.pending, wantRole: s.wantRole || "", registered: s.registered || "",
      archived: !!s.archived, archivedAt: s.archivedAt || "", archivedBy: s.archivedBy || "", archiveNote: s.archiveNote || "",
      salary: s.salary || 0, hired: s.hired || "" };
  });
}
function salaryOf_(v) {
  const n = Number(String(v).replace(/[, ]/g, ""));
  if (isNaN(n) || n < 0 || n > 10000000) throw new Error("SALARY_NEEDED");
  return Math.round(n * 100) / 100;
}
function dayOf_(v) {
  const d = String(v || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error("Please enter a date.");
  return d;
}
function hash_(salt, password) {
  let h = salt + "|" + password;
  for (let i = 0; i < 300; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt));
  return h;
}

function login_(data) {
  const user = String(data.user || "").trim().toLowerCase();
  const password = String(data.password || "");
  const cache = CacheService.getScriptCache();
  const failKey = "fails:" + user;
  if (Number(cache.get(failKey) || 0) >= 8 || Number(cache.get("fails") || 0) >= 40) throw new Error("LOCKED");
  let who = null;
  if (user === "admin" || user === "owner") {
    const real = PropertiesService.getScriptProperties().getProperty("ADMIN_PASSWORD");
    if (!real) throw new Error("NO_PASSWORD");
    if (password === real) who = { user: "admin", name: "Admin", role: "admin", builtin: true };
  } else {
    const all = staffList_().filter(x => x.user === user || (x.email && x.email === user))[0];
    if (all && all.pending && hash_(all.salt, password) === all.hash) throw new Error("PENDING_APPROVAL");
    const s = all && all.active !== false && !all.archived && !all.pending && all.role !== NO_ROLE && all.hash ? all : null;
    if (s && hash_(s.salt, password) === s.hash) who = { user: s.user, name: s.name, role: s.role, title: titleOf_(s), roles: rolesOf_(s) };
  }
  if (!who) {
    cache.put(failKey, String(Number(cache.get(failKey) || 0) + 1), 900);
    cache.put("fails", String(Number(cache.get("fails") || 0) + 1), 900);
    throw new Error("WRONG_PASSWORD");
  }
  const token = Utilities.getUuid();
  cache.put("sess:" + token, JSON.stringify(who), 21600); // 6 hours, renewed while in use
  return { token: token, name: who.name, role: who.role, roles: who.roles || [who.role], user: who.user, title: who.title || "", offViews: who.role === "admin" ? [] : roleOffViews_(who.role), roleOff: roleAllOff_(who.role) };
}

function session_(token) {
  const cache = CacheService.getScriptCache();
  const raw = token && cache.get("sess:" + token);
  if (!raw) throw new Error("SESSION_EXPIRED");
  const who = JSON.parse(raw);
  // a session from before the rename: the built-in account was user "owner" with role "owner"
  if (who.user === "owner" && !who.builtin) { who.user = "admin"; who.name = "Admin"; who.role = "admin"; who.builtin = true; }
  if (!who.builtin) { // a deactivated account or a changed role takes effect at once
    const s = staffList_().filter(x => x.user === who.user)[0];
    if (!s || s.active === false || s.archived || s.pending || s.role === NO_ROLE) { cache.remove("sess:" + token); throw new Error("SESSION_EXPIRED"); }
    who.role = s.role; who.name = s.name; who.title = titleOf_(s); who.roles = rolesOf_(s);
  }
  cache.put("sess:" + token, JSON.stringify(who), 21600);
  return who;
}

function saveStaff_(data, who) {
  let user = String(data.user || "").trim().toLowerCase();
  if (!user && data.role === NO_ROLE && data.isNew) { // no sign-in: a user name of the system's own, never shown for signing in
    const taken = staffList_().map(x => x.user);
    do { user = "p-" + Math.floor(100000 + Math.random() * 900000); } while (taken.indexOf(user) >= 0);
  }
  if (!/^[a-z0-9._-]{2,30}$/.test(user) || user === "owner" || user === "admin") throw new Error("User name: 2 to 30 letters or digits, no spaces (and not \"admin\" or \"owner\").");
  const name = String(data.name || "").trim().slice(0, 60);
  if (!name) throw new Error("Please enter the person's name.");
  const rr = roleOf_(data.role || "reception"), role = rr.role;
  const manager = who && who.role === "manager";
  if (manager && TEAM_ROLES.indexOf(role) < 0 && role !== NO_ROLE) throw new Error("MANAGER_ROLES");
  const email = cleanEmail_(data.email);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const list = staffList_();
    let s = list.filter(x => x.user === user)[0];
    if (!s) {
      if (data.isNew === false) throw new Error("No such account");
      s = { user: user };
      list.push(s);
    } else if (data.isNew) {
      throw new Error("That user name is already taken.");
    } else if (manager && TEAM_ROLES.indexOf(s.role) < 0 && s.role !== NO_ROLE) {
      throw new Error("MANAGER_ROLES"); // the manager can't change admin, owner or manager accounts
    }
    if (email && list.some(x => x !== s && x.email === email)) throw new Error("EMAIL_TAKEN");
    s.name = name; s.role = role; s.custom = rr.custom; s.email = email; s.phone = String(data.phone || "").replace(/[^\d+ ]/g, "").trim().slice(0, 20);
    // Monthly salary (ETB) and hiring date: filled in on hiring; the owner sees what to pay each month
    if (data.salary !== undefined && data.salary !== "") s.salary = salaryOf_(data.salary);
    if (data.hired) s.hired = dayOf_(data.hired);
    if (!s.hired) s.hired = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    if (data.isNew && manager && !(s.salary > 0)) throw new Error("SALARY_NEEDED");
    if (!s.archived && !s.pending) s.active = data.active !== false;
    if (data.password) {
      if (String(data.password).length < 8) throw new Error("The password must be at least 8 characters.");
      s.salt = Utilities.getUuid();
      s.hash = hash_(s.salt, String(data.password));
    }
    if (role === NO_ROLE) { delete s.salt; delete s.hash; } // no role, no sign-in
    else if (!s.hash) throw new Error("Please set a password.");
    PropertiesService.getScriptProperties().setProperty("STAFF", JSON.stringify(list));
  } finally {
    lock.releaseLock();
  }
}

// One tap on the Staff screen: an account can sign in, or not. A deactivated person is signed out at their next step
// (session_ checks it). The manager can do this only for the team roles, never for admin, owner or manager accounts.
function setStaffActive_(data, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const list = staffList_();
    const s = list.filter(x => x.user === String(data.user || "").trim().toLowerCase())[0];
    if (!s) throw new Error("No such account");
    if (who.role === "manager" && TEAM_ROLES.indexOf(s.role) < 0) throw new Error("MANAGER_ROLES");
    if (s.user === who.user) throw new Error("STAFF_SELF");
    if (s.archived || s.pending) throw new Error("STAFF_STATE");
    s.active = !!data.active;
    PropertiesService.getScriptProperties().setProperty("STAFF", JSON.stringify(list));
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Roles made by the manager (or the admin) ----------
 * A role of their own, with its name ("Head waiter", "Night guard"…), works like one of the built-in roles: it gets
 * the same screens. Kept in the script properties as [{ key, name, am, base }]. The staff record keeps the built-in
 * role (s.role) and the key of the role's own name (s.custom). */
function customRoles_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("CUSTOM_ROLES") || "[]") || []; } catch (err) { return []; }
}
// All the screens a person has: their role, plus the other roles a combined role of the admin adds (e.g. Bar + Finance)
function rolesOf_(s) {
  const c = s.custom ? customRoles_().filter(r => r.key === s.custom)[0] : null;
  const out = [s.role];
  (c && Array.isArray(c.also) ? c.also : []).forEach(r => { if (ROLES.indexOf(r) >= 0 && r !== "admin" && out.indexOf(r) < 0) out.push(r); });
  return out;
}
function titleOf_(s) {
  const c = s.custom ? customRoles_().filter(r => r.key === s.custom)[0] : null;
  return c ? c.name : "";
}
// A role value from the admin page: a built-in role, or the key of a role of their own
// "none": on the staff list for salaries, taxes and pension only; no account, can never sign in
const NO_ROLE = "none";
function roleOf_(value) {
  const v = String(value || "");
  if (v === NO_ROLE) return { role: NO_ROLE, custom: "" };
  if (ROLES.indexOf(v) >= 0) return { role: v, custom: "" };
  const c = customRoles_().filter(r => r.key === v)[0];
  if (!c) throw new Error("ROLE_UNKNOWN");
  return { role: c.base, custom: c.key };
}
function saveRole_(data, who) {
  const name = safe_(String(data.name || "").trim().slice(0, 40));
  if (!name) throw new Error("ROLE_NAME");
  const base = String(data.base || "");
  if (ROLES.indexOf(base) < 0 || base === "admin") throw new Error("ROLE_BASE");
  if (who.role === "manager" && TEAM_ROLES.indexOf(base) < 0) throw new Error("MANAGER_ROLES");
  // a combined role: more screens on top of the first one (only the admin may add roles outside the team)
  const also = (Array.isArray(data.also) ? data.also : []).map(String).filter((r, i, a) => ROLES.indexOf(r) >= 0 && r !== "admin" && r !== base && a.indexOf(r) === i).slice(0, 5);
  if (who.role === "manager" && also.some(r => TEAM_ROLES.indexOf(r) < 0)) throw new Error("MANAGER_ROLES");
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const roles = customRoles_();
    let r = data.key ? roles.filter(x => x.key === data.key)[0] : null;
    if (data.key && !r) throw new Error("ROLE_UNKNOWN");
    if (roles.some(x => x !== r && x.name.toLowerCase() === name.toLowerCase())) throw new Error("ROLE_SAME");
    if (r && who.role === "manager" && TEAM_ROLES.indexOf(r.base) < 0) throw new Error("MANAGER_ROLES");
    if (!r) { r = { key: "c" + Utilities.getUuid().replace(/-/g, "").slice(0, 8) }; roles.push(r); }
    if (r.also && who.role === "manager" && r.also.some(x => TEAM_ROLES.indexOf(x) < 0)) throw new Error("MANAGER_ROLES");
    r.name = name; r.am = safe_(String(data.am || "").trim().slice(0, 40)); r.base = base; r.also = also;
    const props = PropertiesService.getScriptProperties();
    props.setProperty("CUSTOM_ROLES", JSON.stringify(roles));
    // the people with this role get what the new base role can do
    const list = staffList_();
    list.forEach(x => { if (x.custom === r.key) x.role = base; });
    props.setProperty("STAFF", JSON.stringify(list));
  } finally {
    lock.releaseLock();
  }
}
function deleteRole_(data, who) {
  const roles = customRoles_();
  const r = roles.filter(x => x.key === data.key)[0];
  if (!r) throw new Error("ROLE_UNKNOWN");
  if (who.role === "manager" && TEAM_ROLES.indexOf(r.base) < 0) throw new Error("MANAGER_ROLES");
  if (staffList_().some(x => x.custom === r.key && !x.archived)) throw new Error("ROLE_IN_USE");
  PropertiesService.getScriptProperties().setProperty("CUSTOM_ROLES", JSON.stringify(roles.filter(x => x !== r)));
}

/* ---------- A new employee registers; the general manager (or the admin) approves ---------- */
const cleanEmail_ = v => {
  const e = String(v || "").trim().toLowerCase().slice(0, 120);
  if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error("EMAIL_BAD");
  return e;
};
function register_(data) {
  if (data.website) return; // filled by robots only
  const cache = CacheService.getScriptCache();
  if (Number(cache.get("registers") || 0) >= 20) throw new Error("TOO_MANY");
  const user = String(data.user || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,30}$/.test(user) || user === "owner" || user === "admin") throw new Error("REG_USER");
  const name = safe_(String(data.name || "").trim().slice(0, 60));
  if (!name) throw new Error("REG_NAME");
  const email = cleanEmail_(data.email);
  if (!email) throw new Error("EMAIL_BAD");
  if (String(data.password || "").length < 8) throw new Error("REG_PASSWORD");
  // the job they ask for: a team role or a role of the manager's own; the manager decides in the end
  let want = "";
  try { const rr = roleOf_(data.role); if (TEAM_ROLES.indexOf(rr.role) >= 0) want = rr.custom || rr.role; } catch (err) {}
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const list = staffList_();
    if (list.some(x => x.user === user)) throw new Error("REG_TAKEN");
    if (list.some(x => x.email === email)) throw new Error("EMAIL_TAKEN");
    const salt = Utilities.getUuid();
    list.push({ user: user, name: name, role: "waiter", custom: "", email: email, phone: String(data.phone || "").replace(/[^\d+ ]/g, "").trim().slice(0, 20),
      active: false, pending: true, wantRole: want, registered: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm"),
      salt: salt, hash: hash_(salt, String(data.password)) });
    PropertiesService.getScriptProperties().setProperty("STAFF", JSON.stringify(list));
  } finally {
    lock.releaseLock();
  }
  cache.put("registers", String(Number(cache.get("registers") || 0) + 1), 3600);
  try {
    MailApp.sendEmail({ to: NOTIFY_EMAIL || Session.getEffectiveUser().getEmail(), name: "Selam Village Families",
      subject: "New employee registration: " + name,
      body: name + " (" + user + ", " + email + ") registered on the staff page and is waiting for approval.\n\nOpen " + adminUrl_() + " → Staff to approve them." });
  } catch (err) {}
}
function approveStaff_(data, who) {
  const rr = roleOf_(data.role);
  if (who.role === "manager" && TEAM_ROLES.indexOf(rr.role) < 0 && rr.role !== NO_ROLE) throw new Error("MANAGER_ROLES");
  let s;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const list = staffList_();
    s = list.filter(x => x.user === data.user && x.pending)[0];
    if (!s) throw new Error("No such account");
    s.role = rr.role; s.custom = rr.custom; s.pending = false; s.active = true;
    if (data.salary !== undefined && data.salary !== "") s.salary = salaryOf_(data.salary);
    if (who.role === "manager" && !(s.salary > 0)) throw new Error("SALARY_NEEDED");
    s.hired = data.hired ? dayOf_(data.hired) : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    s.approvedBy = who.name; s.approvedAt = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm");
    PropertiesService.getScriptProperties().setProperty("STAFF", JSON.stringify(list));
  } finally {
    lock.releaseLock();
  }
  if (s.email) try {
    MailApp.sendEmail({ to: s.email, name: "Selam Village Families", subject: "Your Selam Village account is ready",
      body: "Hello " + s.name + ",\n\nYour account was approved. Sign in with your user name \"" + s.user + "\" and your password at:\n" + adminUrl_() +
        "\n\nሰላም " + s.name + "፣ መለያዎ ጸድቋል። በተጠቃሚ ስምዎ እና በይለፍ ቃልዎ ይግቡ።" });
  } catch (err) {}
}
function refuseStaff_(data, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const list = staffList_();
    const s = list.filter(x => x.user === data.user && x.pending)[0];
    if (!s) throw new Error("No such account");
    PropertiesService.getScriptProperties().setProperty("STAFF", JSON.stringify(list.filter(x => x !== s)));
  } finally {
    lock.releaseLock();
  }
}
// Left or fired: off the regular list, into the archive (nothing is deleted; the user name stays taken). Restore brings them back.
function archiveStaff_(data, who, archive) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const list = staffList_();
    const s = list.filter(x => x.user === data.user && !x.pending)[0];
    if (!s) throw new Error("No such account");
    if (who.role === "manager" && TEAM_ROLES.indexOf(s.role) < 0) throw new Error("MANAGER_ROLES");
    if (s.user === who.user) throw new Error("STAFF_SELF");
    if (archive) {
      s.archived = true; s.active = false; s.archivedBy = who.name; s.archiveNote = safe_(String(data.note || "").trim().slice(0, 200));
      s.archivedAt = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    } else {
      s.archived = false; s.active = true; s.archivedAt = ""; s.archivedBy = ""; s.archiveNote = "";
    }
    PropertiesService.getScriptProperties().setProperty("STAFF", JSON.stringify(list));
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Forgot password: a link by email (valid one hour, used once) ----------
 * The link always points to the staff page set in the ADMIN_URL script property (never to an address sent by the
 * browser). The answer is the same whether or not the account exists, so nobody can find out who works here. */
function adminUrl_() {
  return PropertiesService.getScriptProperties().getProperty("ADMIN_URL") || "https://solomonhailedereje.github.io/selam-village/admin.html";
}
function forgotPassword_(data) {
  const q = String(data.who || "").trim().toLowerCase();
  if (!q) throw new Error("FORGOT_EMPTY");
  const cache = CacheService.getScriptCache();
  if (Number(cache.get("forgot") || 0) >= 30) throw new Error("TOO_MANY");
  cache.put("forgot", String(Number(cache.get("forgot") || 0) + 1), 3600);
  const s = staffList_().filter(x => (x.user === q || (x.email && x.email === q)) && x.active !== false && !x.archived && !x.pending)[0];
  if (!s || !s.email) return;
  const perUser = "forgot:" + s.user;
  if (Number(cache.get(perUser) || 0) >= 3) return;
  cache.put(perUser, String(Number(cache.get(perUser) || 0) + 1), 3600);
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
  cache.put("reset:" + token, s.user, 3600);
  const link = adminUrl_() + "?reset=" + token;
  MailApp.sendEmail({ to: s.email, name: "Selam Village Families", subject: "Reset your Selam Village password · የይለፍ ቃል መቀየሪያ",
    body: "Hello " + s.name + ",\n\nSomeone (hopefully you) asked to reset the password of your Selam Village staff account (user name: " + s.user + ").\n" +
      "Open this link within one hour to choose a new password:\n\n" + link + "\n\nIf you did not ask for this, ignore this email: your password stays the same.\n\n" +
      "ሰላም " + s.name + "፣ አዲስ የይለፍ ቃል ለመምረጥ ይህንን ሊንክ በአንድ ሰዓት ውስጥ ይክፈቱ። እርስዎ ካልጠየቁ ይህንን ኢሜይል ችላ ይበሉ።",
    htmlBody: "<p>Hello " + escHtml_(s.name) + ",</p><p>Someone (hopefully you) asked to reset the password of your Selam Village staff account (user name: <b>" + s.user + "</b>).</p>" +
      "<p><a href=\"" + link + "\" style=\"background:#8a0303;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold\">Choose a new password</a></p>" +
      "<p style=\"color:#666\">The link works for one hour, once. If you did not ask for this, ignore this email: your password stays the same.</p>" +
      "<p style=\"color:#666\">አዲስ የይለፍ ቃል ለመምረጥ ከላይ ያለውን ቁልፍ በአንድ ሰዓት ውስጥ ይጫኑ። እርስዎ ካልጠየቁ ይህንን ኢሜይል ችላ ይበሉ።</p>" });
}
const escHtml_ = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function resetPassword_(data) {
  const cache = CacheService.getScriptCache();
  const token = String(data.token || "").replace(/[^a-f0-9]/gi, "");
  const user = token && cache.get("reset:" + token);
  if (!user) throw new Error("RESET_EXPIRED");
  if (data.check) return { user: user }; // the page asks whether the link still works before showing the form
  if (String(data.password || "").length < 8) throw new Error("REG_PASSWORD");
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const list = staffList_();
    const s = list.filter(x => x.user === user && !x.archived && !x.pending)[0];
    if (!s) throw new Error("RESET_EXPIRED");
    s.salt = Utilities.getUuid();
    s.hash = hash_(s.salt, String(data.password));
    PropertiesService.getScriptProperties().setProperty("STAFF", JSON.stringify(list));
  } finally {
    lock.releaseLock();
  }
  cache.remove("reset:" + token);
  cache.remove("fails:" + user);
  return { user: user };
}

function dashboard_(daysWanted) {
  const days = Math.min(Math.max(Number(daysWanted) || 30, 1), 365);
  const tz = Session.getScriptTimeZone();
  const dayKey = d => Utilities.formatDate(d, tz, "yyyy-MM-dd");
  const now = Date.now();
  const keys = [];
  for (let i = days - 1; i >= 0; i--) keys.push(dayKey(new Date(now - i * 864e5)));
  const first = keys[0];
  const inRange = d => d instanceof Date && dayKey(d) >= first;

  // Visits
  const perDay = {};
  keys.forEach(k => { perDay[k] = { views: 0, ids: {} }; });
  const all = {}, pages = {}, refs = {}, langs = {}, devices = {};
  let views = 0, newVisitors = 0;
  const add = (o, k) => { o[k] = (o[k] || 0) + 1; };
  const vs = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(VISITS_SHEET);
  if (vs && vs.getLastRow() > 1) {
    vs.getRange(2, 1, vs.getLastRow() - 1, VISIT_HEADERS.length).getValues().forEach(r => {
      if (!inRange(r[0])) return;
      const k = dayKey(r[0]);
      if (!perDay[k]) return;
      views++;
      perDay[k].views++;
      perDay[k].ids[r[2]] = 1;
      all[r[2]] = 1;
      if (r[3] === "Yes") newVisitors++;
      add(pages, r[1] || "index.html");
      add(refs, r[5] || "Direct (typed or bookmarked)");
      add(langs, r[4] || "English");
      add(devices, r[6] || "Computer");
    });
  }
  const top = (o, n) => Object.keys(o).map(k => [k, o[k]]).sort((a, b) => b[1] - a[1]).slice(0, n);

  // Orders
  const orderDays = {};
  keys.forEach(k => { orderDays[k] = { Catering: 0, Meat: 0, Rooms: 0 }; });
  const byType = { Catering: 0, Meat: 0, Rooms: 0 };
  const statuses = {};
  let waiting = 0;
  Object.keys(SHEET_NAMES).forEach(kind => {
    const t = readTable_(SHEET_NAMES[kind]);
    if (!t) return;
    const iR = t.headers.indexOf("Received"), iS = t.headers.indexOf("Status");
    t.rows.forEach(r => {
      const status = String(r[iS] || "New");
      if (status === "New" || status === "Pending") waiting++; // (rooms: Pending = waiting for staff to confirm)
      if (!inRange(r[iR])) return;
      const k = dayKey(r[iR]);
      if (!orderDays[k]) return;
      orderDays[k][kind]++;
      byType[kind]++;
      add(statuses, status);
    });
  });

  return {
    days,
    visits: {
      views, visitors: Object.keys(all).length, newVisitors,
      perDay: keys.map(k => ({ day: k, views: perDay[k].views, visitors: Object.keys(perDay[k].ids).length })),
      pages: top(pages, 10), refs: top(refs, 10), langs: top(langs, 5), devices: top(devices, 5),
    },
    orders: { perDay: keys.map(k => Object.assign({ day: k }, orderDays[k])), byType, statuses, waiting },
    rooms: roomStats_(keys),
    food: foodStats_(keys),
    floor: floorStats_(keys),
  };
}

function orders_(who) {
  const tz = Session.getScriptTimeZone();
  const only = who && ORDER_KINDS[who.role];
  // Room reservations have their own Rooms page
  return Object.keys(SHEET_NAMES).filter(kind => kind !== "Rooms" && (!only || only.indexOf(kind) >= 0)).map(kind => {
    const t = readTable_(SHEET_NAMES[kind]);
    if (!t) return { kind, name: SHEET_NAMES[kind], headers: [], rows: [] };
    const rows = t.rows.map((r, i) => {
      const values = {};
      t.headers.forEach((h, j) => {
        const v = r[j];
        values[h] = v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd HH:mm") : String(v);
      });
      return { row: i + 2, values };
    }).reverse().slice(0, 300);
    return { kind, name: SHEET_NAMES[kind], headers: t.headers, rows, gid: t.sheet.getSheetId() };
  });
}

// Room bookings sent from the website that still wait for the rooms coordinator's check (Rooms → Online applications)
function roomAppsWaiting_() {
  const t = readTable_(SHEET_NAMES.Rooms);
  if (!t) return 0;
  const iS = t.headers.indexOf("Status"), iSrc = t.headers.indexOf("Source"), iNo = t.headers.indexOf("Room number");
  return t.rows.filter(r => String(r[iSrc]) === "Website" && (String(r[iS]) === "Pending" || (String(r[iS]) === "Confirmed" && iNo >= 0 && !String(r[iNo]).replace(/^'/, "")))).length;
}

function setStatus_(data, who) {
  const only = who && ORDER_KINDS[who.role];
  if (only && only.indexOf(data.kind) < 0) throw new Error("NOT_ALLOWED");
  const name = data.kind !== "Rooms" && SHEET_NAMES[data.kind];
  const t = name && readTable_(name);
  if (!t) throw new Error("No such sheet");
  const col = t.headers.indexOf("Status") + 1;
  const row = Number(data.row);
  if (!col || !(row >= 2 && row <= t.sheet.getLastRow())) throw new Error("No such row");
  t.sheet.getRange(row, col).setValue(safe_(String(data.status || "New").slice(0, 40)));
}

// What one serving takes from the stock: [{ id, qty }]. Older dishes have one stock item ("Stock item" / "Stock per serving").
function recipeOf_(json, stockId, stockQty) {
  let list = [];
  try { list = JSON.parse(String(json || "[]")); } catch (err) {}
  list = (Array.isArray(list) ? list : []).filter(l => l && /^[\w-]{2,20}$/.test(String(l.id)) && Number(l.qty) > 0)
    .map(l => ({ id: String(l.id), qty: Math.round(Number(l.qty) * 1000) / 1000 }));
  if (!list.length && String(stockId || "").trim()) list = [{ id: String(stockId).trim(), qty: Number(stockQty) > 0 ? Number(stockQty) : 1 }];
  return list;
}
function readMenu_(publicOnly) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MENU_SHEET);
  let items = [];
  if (sheet && sheet.getLastRow() > 1) {
    items = sheet.getRange(2, 1, sheet.getLastRow() - 1, MENU_HEADERS.length).getValues().map(r => ({
      cat: String(r[0]).trim().toLowerCase(),
      nameEn: String(r[1]), nameAm: String(r[2]), descEn: String(r[3]), descAm: String(r[4]),
      tag: String(r[5]).trim().toLowerCase(), photo: String(r[6]).trim(),
      show: !(r[7] === false || /^(false|no|0)$/i.test(String(r[7]).trim())),
      id: String(r[8] || "").trim(), price: r[9] === "" || r[9] == null ? "" : Number(r[9]) || 0,
      order: r[10] === true || /^(true|yes|1)$/i.test(String(r[10]).trim()),
      // where the dish is made (kitchen, bar or butcher); bar dishes go to the bar unless set otherwise
      station: String(r[11]).trim() === COOKED_ ? "butcher" : STATIONS.indexOf(String(r[11]).trim()) >= 0 ? String(r[11]).trim() : String(r[0]).trim().toLowerCase() === "bar" ? "bar" : "kitchen",
      cook: String(r[11]).trim() === COOKED_, // butcher dish that the kitchen then cooks (tibs): on both screens, paid at the butcher cashier
      byKg: r[12] === true || /^(true|yes|1)$/i.test(String(r[12]).trim()), // price is per kilo, ordered in 0.5 kg steps
      meat: MEATS.indexOf(String(r[13]).trim()) >= 0 ? String(r[13]).trim() : "",
      stockId: String(r[14] || "").trim(), stockQty: Number(r[15]) > 0 ? Number(r[15]) : 1,
      recipe: recipeOf_(r[16], r[14], r[15]),
    })).filter(it => (it.nameEn || it.nameAm) && MENU_CATEGORIES.indexOf(it.cat) >= 0);
    if (publicOnly) items = items.filter(it => it.show);
  }
  let covers = {};
  try { covers = JSON.parse(PropertiesService.getScriptProperties().getProperty("MENU_COVERS") || "{}"); } catch (err) {}
  return { items, covers, ordering: foodSettings_(), soldOut: soldOutList_() };
}

function publicMenu_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("menu");
  // the clock part (open now? vegan only today?) is worked out on every request, never cached
  const withNow = m => { m.ordering = Object.assign({}, m.ordering, foodNow_(m.ordering)); m.ordering.open = m.ordering.openNow; return m; };
  if (hit) return withNow(JSON.parse(hit));
  const menu = Object.assign({ ok: true }, readMenu_(true));
  menu.items.forEach(it => {
    it.vegan = isVegan_(it);
    if (it.byKg) it.order = false; // sold by the kilo: ordered at the restaurant, not online (yet)
    delete it.station; delete it.cook; delete it.meat; delete it.stockId; delete it.stockQty; delete it.recipe;
  });
  if (!pricesShown_().menu) { // menu prices hidden: no prices, and so no online ordering
    menu.items.forEach(it => { it.price = ""; });
    menu.ordering = Object.assign({}, menu.ordering, { open: false });
  }
  const text = JSON.stringify(menu);
  if (text.length < 90000) cache.put("menu", text, 600);
  return withNow(menu);
}

// The three stock columns of a dish: first stock item, its quantity (kept for older sheets), and the whole recipe
function recipeCols_(it) {
  const list = Array.isArray(it.recipe) ? recipeOf_(JSON.stringify(it.recipe), "", "") : recipeOf_("", it.stockId, it.stockQty);
  return list.length ? [list[0].id, list[0].qty, JSON.stringify(list)] : ["", "", ""];
}
function saveMenu_(data) {
  const items = Array.isArray(data.items) ? data.items.slice(0, 400) : null;
  if (!items) throw new Error("No menu");
  const str = (v, n) => safe_(String(v == null ? "" : v).trim().slice(0, n));
  const rows = items
    .filter(it => it && MENU_CATEGORIES.indexOf(it.cat) >= 0 && (it.nameEn || it.nameAm))
    .map(it => [it.cat, str(it.nameEn, 120), str(it.nameAm, 120), str(it.descEn, 1000), str(it.descAm, 1000),
      MENU_TAGS.indexOf(it.tag) >= 0 ? it.tag : "", str(it.photo, 500), it.show !== false,
      /^[\w-]{2,20}$/.test(String(it.id || "")) ? String(it.id) : "d" + Utilities.getUuid().replace(/-/g, "").slice(0, 8),
      it.price === "" || it.price == null || isNaN(Number(it.price)) ? "" : Math.max(0, Math.round(Number(it.price))), it.order === true,
      it.station === COOKED_ || (it.station === "butcher" && it.cook === true) ? COOKED_ : STATIONS.indexOf(it.station) >= 0 ? it.station : it.cat === "bar" ? "bar" : "kitchen", it.byKg === true,
      MEATS.indexOf(it.meat) >= 0 ? it.meat : ""].concat(recipeCols_(it)));
  const covers = {};
  MENU_CATEGORIES.forEach(c => { if (data.covers && data.covers[c]) covers[c] = String(data.covers[c]).slice(0, 500); });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sheet_(MENU_SHEET, MENU_HEADERS);
    sheet.getRange(1, 1, 1, MENU_HEADERS.length).setValues([MENU_HEADERS]).setFontWeight("bold");
    if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).clearContent().removeCheckboxes();
    if (rows.length) {
      sheet.getRange(2, 1, rows.length, MENU_HEADERS.length).setValues(rows);
      sheet.getRange(2, 8, rows.length, 1).insertCheckboxes();
      sheet.getRange(2, 11, rows.length, 1).insertCheckboxes();
      sheet.getRange(2, 13, rows.length, 1).insertCheckboxes();
    }
    PropertiesService.getScriptProperties().setProperty("MENU_COVERS", JSON.stringify(covers));
    CacheService.getScriptCache().remove("menu");
  } finally {
    lock.releaseLock();
  }
}

// Photos uploaded from the admin page are kept in a Google Drive folder, shared "anyone with the link can view"
function upload_(data) {
  const types = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  if (!types[data.mime]) throw new Error("Please use a JPG, PNG or WebP photo");
  const bytes = Utilities.base64Decode(String(data.data || ""));
  if (bytes.length > 8 * 1024 * 1024) throw new Error("Photo is too large (8 MB max)");
  const props = PropertiesService.getScriptProperties();
  let folder = null;
  try { folder = DriveApp.getFolderById(props.getProperty("IMAGE_FOLDER_ID")); } catch (err) {}
  if (!folder) {
    folder = DriveApp.createFolder("Selam Village website photos");
    props.setProperty("IMAGE_FOLDER_ID", folder.getId());
  }
  const base = String(data.name || "photo").replace(/\.[^.]*$/, "").replace(/[^\w\- ]+/g, "").slice(0, 60) || "photo";
  const file = folder.createFile(Utilities.newBlob(bytes, data.mime, base + "." + types[data.mime]));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return "https://lh3.googleusercontent.com/d/" + file.getId() + "=w1600";
}

/* ---------- helpers ---------- */
function sheet_(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (sheet) return sheet;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
      sheet.setFrozenRows(1);
    }
    return sheet;
  } finally {
    lock.releaseLock();
  }
}

function readTable_(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 1) return null;
  const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  return { sheet, headers: values[0].map(String), rows: values.slice(1) };
}

// Text typed on the website must never run as a spreadsheet formula
function safe_(v) {
  return typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v;
}

// Keeps typed text exactly as typed: phone numbers keep their leading 0, dates and numbers stay text
// Ethiopian time (Amharic texts): the day starts at 6 in the morning — 06:00 = 12 ሰዓት, 14:00 = ከሰዓት በኋላ 8 ሰዓት
function etTime_(s) {
  return String(s || "").replace(/\b(\d{1,2}):(\d{2})\b/g, (_, hh, mm) => {
    const h = Number(hh) % 24, e = ((h - 6) % 12 + 12) % 12 || 12;
    const part = h >= 6 && h < 12 ? "ጠዋት" : h >= 12 && h < 18 ? "ከሰዓት በኋላ" : h >= 18 ? "ማታ" : "ሌሊት";
    return part + " " + e + (mm !== "00" ? ":" + mm : "") + " ሰዓት";
  });
}
// Ethiopian calendar (Amharic texts): "2026-12-04" → "ኅዳር 25, 2019 ዓ.ም."
function etDate_(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || "");
  const fl = Math.floor, y = +m[1], mo = +m[2], d = +m[3], a = fl((14 - mo) / 12), y2 = y + 4800 - a, m2 = mo + 12 * a - 3;
  const j = d + fl((153 * m2 + 2) / 5) + 365 * y2 + fl(y2 / 4) - fl(y2 / 100) + fl(y2 / 400) - 32045, E = 1723856;
  const r = (j - E) % 1461, n = (r % 365) + 365 * fl(r / 1460);
  const ey = 4 * fl((j - E) / 1461) + fl(r / 365) - fl(r / 1460), em = fl(n / 30) + 1, ed = (n % 30) + 1;
  const M = ["መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት", "መጋቢት", "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜ"];
  return M[em - 1] + " " + ed + ", " + ey + " ዓ.ም.";
}
function text_(v) {
  return typeof v === "string" && v !== "" ? "'" + v : v;
}

/* ======================================================================
 * Room reservations: rooms & prices, availability, guest details, ID document, telebirr payment and QR code
 * Each reservation gets a code like SV-K7P3QX. The QR code the guest receives contains only that code.
 * ID documents are kept in a PRIVATE Drive folder; only signed-in staff can open them from the admin page.
 * ==================================================================== */
const RES_HEADERS = ["Received", "Status", "Code", "Source", "Stay type", "Room type", "Room number", "Check in", "Check out", "Guests", "Rooms",
  "Price", "Payment", "Paid", "Payment ref", "Hold until",
  "Full name", "Phone", "Email", "Nationality", "ID type", "ID number", "Home address", "Notes", "Document", "Language", "Created by", "History", "Offers by email", "Refusal reason"];
const RES_STATUSES = ["Awaiting payment", "Pending", "Confirmed", "Checked in", "Checked out", "Cancelled"];
const RES_EDITABLE = ["Stay type", "Room type", "Room number", "Check in", "Check out", "Guests", "Rooms", "Price", "Payment", "Paid",
  "Full name", "Phone", "Email", "Nationality", "ID type", "ID number", "Home address", "Notes", "Language", "Offers by email"];
const RES_REQUIRED = ["Full name", "Phone", "Check in", "Check out", "Nationality", "ID type", "ID number"];
// Website form labels (script.js FIELD_LABELS) → reservation columns
const RES_FROM_WEB = { "Room": "Room type", "Name": "Full name", "Message": "Notes" };
// Statuses that keep a room taken (Awaiting payment only until "Hold until")
const RES_HOLDING = ["Awaiting payment", "Pending", "Confirmed", "Checked in"];
// All rooms are the same kind; guests choose a package: the Day package (day only, no night) or the Night package (per night)
const ROOM_TYPES = { room: "Room" };
const STAY_DAY = "Day package", STAY_NIGHT = "Night package";
const MAX_GUESTS_PER_ROOM = 2; // never more than 2 guests in one room

/* ---------- Prices on the website: the owner can hide or show them (admin page → Settings) ---------- */
// The prices stay saved either way; hiding only stops the website (and guest emails) from showing them.
function pricesShown_() {
  const p = PropertiesService.getScriptProperties();
  return { rooms: p.getProperty("SHOW_ROOM_PRICES") !== "false", menu: p.getProperty("SHOW_MENU_PRICES") !== "false" };
}
function setPricesShown_(data) {
  const key = data.which === "menu" ? "SHOW_MENU_PRICES" : "SHOW_ROOM_PRICES";
  PropertiesService.getScriptProperties().setProperty(key, data.on ? "true" : "false");
  CacheService.getScriptCache().remove("menu");
  return pricesShown_();
}

/* ---------- Rooms & prices (set by the owner on the admin page: Rooms → Room settings) ---------- */
function roomSettings_() {
  const def = {
    rooms: Array.from({ length: 10 }, (_, i) => ({ no: String(i + 1), type: "room", oos: false, oosFrom: "", oosTo: "", note: "" })),
    prices: { room: { day: 0, night: 0 } },
    dayHours: "08:00 – 18:00", checkIn: "14:00", checkOut: "11:00", holdMinutes: 30,
  };
  try {
    const saved = JSON.parse(PropertiesService.getScriptProperties().getProperty("ROOM_SETTINGS") || "null");
    if (saved) {
      const out = Object.assign(def, saved);
      // Settings saved when there were single and double rooms: one kind of room now
      out.rooms = out.rooms.map(r => Object.assign({}, r, { type: "room" }));
      const p = saved.prices || {};
      const old = p.room || p.double || p.single || { day: 0, night: 0 };
      out.prices = { room: { day: Number(old.day) || 0, night: Number(old.night) || 0 } };
      return out;
    }
  } catch (err) {}
  return def;
}

function saveRoomSettings_(data) {
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
  const num = v => Math.max(0, Math.round(Number(v) || 0));
  const seen = {};
  const rooms = (Array.isArray(data.rooms) ? data.rooms : []).slice(0, 100).map(r => ({
    no: String(r.no || "").trim().slice(0, 10), type: "room",
    oos: !!r.oos, oosFrom: iso(r.oosFrom), oosTo: iso(r.oosTo), note: String(r.note || "").slice(0, 120),
  })).filter(r => r.no && !seen[r.no] && (seen[r.no] = 1));
  if (!rooms.length) throw new Error("Add at least one room.");
  const prices = {};
  Object.keys(ROOM_TYPES).forEach(t => { const p = (data.prices || {})[t] || {}; prices[t] = { day: num(p.day), night: num(p.night) }; });
  const settings = {
    rooms: rooms, prices: prices,
    dayHours: String(data.dayHours || "08:00 – 18:00").slice(0, 40),
    checkIn: String(data.checkIn || "14:00").slice(0, 10), checkOut: String(data.checkOut || "11:00").slice(0, 10),
    holdMinutes: Math.min(120, Math.max(10, num(data.holdMinutes) || 30)),
  };
  PropertiesService.getScriptProperties().setProperty("ROOM_SETTINGS", JSON.stringify(settings));
}

// One kind of room (older bookings say "Single Room" or "Double Room": they count as rooms too)
const typeKey_ = label => "room";
const stayOf_ = v => (/day/i.test(String(v || "")) ? STAY_DAY : STAY_NIGHT);
const addDays_ = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const todayIso_ = () => Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
const roomList_ = v => String(v || "").split(/[,\s]+/).filter(Boolean);

// The days a stay uses: overnight = check-in day up to (not including) the check-out day; day use = that one day
function stayDays_(ci, co, stay) {
  if (stay === STAY_DAY) return [ci];
  const out = [];
  for (let d = ci; d < co && out.length < 366; d = addDays_(d, 1)) out.push(d);
  return out;
}
// What a stay takes of a room: "D<date>" = the day (Day package, e.g. 08:00 – 18:00), "N<date>" = the night starting that date.
// A Day package and a Night package may share a room on the same date (day guest leaves, night guest arrives);
// two Day packages, or two nights, in one room may not. A guest staying several nights keeps the room the days in between.
function staySlots_(ci, co, stay) {
  if (stay === STAY_DAY) return ci ? ["D" + ci] : [];
  const out = [];
  for (let d = ci; d < co && out.length < 732; d = addDays_(d, 1)) { if (d > ci) out.push("D" + d); out.push("N" + d); }
  return out;
}
const slotDate_ = slot => String(slot).slice(1);
const nightsOf_ = (ci, co) => Math.max(0, Math.round((Date.parse(co) - Date.parse(ci)) / 864e5));

function roomOut_(room, day) {
  return room.oos && (!room.oosFrom || day >= room.oosFrom) && (!room.oosTo || day <= room.oosTo);
}
function inService_(settings, type, day) {
  return settings.rooms.filter(r => r.type === type && !roomOut_(r, day)).length;
}

// Reservations that keep rooms taken: [{ code, type, days, rooms, numbers }]
function holdingStays_(t) {
  const h = name => t.headers.indexOf(name);
  const now = Date.now();
  const tz = Session.getScriptTimeZone();
  const str = (r, name) => { const v = r[h(name)]; return v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd") : String(v == null ? "" : v); };
  return t.rows.filter(r => {
    const st = String(r[h("Status")]);
    if (RES_HOLDING.indexOf(st) < 0) return false;
    if (st === "Awaiting payment") { const until = r[h("Hold until")]; return until instanceof Date ? until.getTime() > now : Date.parse(until) > now; }
    return true;
  }).map(r => ({
    code: str(r, "Code"), type: typeKey_(str(r, "Room type")), rooms: Math.max(1, Number(str(r, "Rooms")) || 1),
    days: stayDays_(str(r, "Check in"), str(r, "Check out"), stayOf_(str(r, "Stay type"))), numbers: roomList_(str(r, "Room number")),
    slots: staySlots_(str(r, "Check in"), str(r, "Check out"), stayOf_(str(r, "Stay type"))),
  }));
}

// Free rooms of a type for every part of a stay (staySlots_: its day and/or nights; the lowest counts)
function freeCount_(settings, stays, type, slots, excludeCode) {
  let min = Infinity;
  slots.forEach(sl => {
    const taken = stays.filter(s => s.code !== excludeCode && s.type === type && s.slots.indexOf(sl) >= 0).reduce((n, s) => n + s.rooms, 0);
    min = Math.min(min, inService_(settings, type, slotDate_(sl)) - taken);
  });
  return slots.length ? Math.max(0, min) : 0;
}

function priceOf_(settings, type, stay, ci, co, rooms) {
  const p = settings.prices[type] || { day: 0, night: 0 };
  return stay === STAY_DAY ? p.day * rooms : p.night * nightsOf_(ci, co) * rooms;
}

// Public: prices and free rooms (rooms.html)
function publicRooms_(p) {
  const settings = roomSettings_();
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
  const stay = stayOf_(p.stay), ci = iso(p.ci), co = stay === STAY_DAY ? ci : iso(p.co);
  const valid = ci && co && (stay === STAY_DAY || co > ci) && ci >= addDays_(todayIso_(), -1);
  const stays = valid ? holdingStays_(resTable_()) : [];
  const days = valid ? staySlots_(ci, co, stay) : [];
  const pay = telebirrConfig_().mode;
  const show = pricesShown_().rooms; // prices hidden: no prices, no totals and no online payment on the website
  return {
    ok: true, stay: stay, valid: !!valid, nights: stay === STAY_DAY ? 0 : nightsOf_(ci, co),
    dayHours: settings.dayHours, checkIn: settings.checkIn, checkOut: settings.checkOut, payOnline: pay !== "off" && show, holdMinutes: settings.holdMinutes,
    pricesShown: show,
    types: Object.keys(ROOM_TYPES).map(k => ({
      key: k, label: ROOM_TYPES[k], rooms: settings.rooms.filter(r => r.type === k).length,
      priceDay: show ? settings.prices[k].day : 0, priceNight: show ? settings.prices[k].night : 0,
      free: valid ? freeCount_(settings, stays, k, days, "") : null,
      total: valid && show ? priceOf_(settings, k, stay, ci, co, 1) : null,
    })),
  };
}

// Staff: room numbers free for a stay (for the room number list on the admin page)
function freeRoomNumbers_(data) {
  const settings = roomSettings_();
  const type = typeKey_(data.type) || data.type;
  const stay = stayOf_(data.stay);
  const slots = staySlots_(String(data.ci || ""), String(stay === STAY_DAY ? data.ci : data.co || ""), stay);
  const stays = holdingStays_(resTable_()).filter(s => s.code !== data.exclude);
  return settings.rooms.filter(r => (!ROOM_TYPES[type] || r.type === type) && !slots.some(sl => roomOut_(r, slotDate_(sl))) &&
    !stays.some(s => s.numbers.indexOf(r.no) >= 0 && s.slots.some(sl => slots.indexOf(sl) >= 0))).map(r => r.no);
}

// Room numbers given to a booking must exist and be free for its day/nights (never two bookings in one room at once)
function checkRoomNos_(numbers, res, excludeCode) {
  const nos = roomList_(numbers);
  if (!nos.length) return;
  if (nos.length !== new Set(nos).size) throw new Error("The same room number was chosen twice.");
  const all = roomSettings_().rooms.map(r => r.no);
  const unknown = nos.filter(no => all.indexOf(no) < 0);
  if (unknown.length) throw new Error("There is no room " + unknown.join(", ") + ".");
  const free = freeRoomNumbers_({ type: res["Room type"] || "room", stay: res["Stay type"], ci: res["Check in"], co: res["Check out"], exclude: excludeCode });
  const busy = nos.filter(no => free.indexOf(no) < 0);
  if (busy.length) throw new Error("Room " + busy.join(", ") + " is already booked for these dates. Choose another.");
}

// Settings + the next 14 days of free rooms, for the admin Rooms page
function roomInfo_() {
  const settings = roomSettings_();
  const stays = holdingStays_(resTable_());
  const today = todayIso_();
  const calendar = [];
  for (let i = 0; i < 14; i++) {
    const d = addDays_(today, i), row = { day: d };
    Object.keys(ROOM_TYPES).forEach(k => {
      row[k] = freeCount_(settings, stays, k, ["N" + d], ""); // free tonight
      row[k + "Total"] = inService_(settings, k, d);
    });
    calendar.push(row);
  }
  const tb = telebirrConfig_();
  return { settings: settings, calendar: calendar, roomTypes: ROOM_TYPES, telebirr: { mode: tb.mode, env: tb.env } };
}

/* ---------- Reservation sheet ---------- */
function resTable_() {
  const sheet = sheet_(SHEET_NAMES.Rooms, RES_HEADERS);
  // Columns added in later versions go at the end of an older sheet
  const have = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
  const missing = RES_HEADERS.filter(h => have.indexOf(h) < 0);
  if (missing.length) sheet.getRange(1, have.filter(String).length + 1, 1, missing.length).setValues([missing]).setFontWeight("bold");
  const t = readTable_(SHEET_NAMES.Rooms);
  return { sheet: sheet, headers: t.headers, rows: t.rows };
}

function resObj_(headers, row, rowNum) {
  const tz = Session.getScriptTimeZone();
  const o = { _row: rowNum };
  headers.forEach((h, j) => {
    const v = row[j];
    // (a row just written still has the leading ' that keeps text as text: drop it)
    o[h] = v instanceof Date ? Utilities.formatDate(v, tz, h === "Received" || h === "Hold until" ? "yyyy-MM-dd HH:mm" : "yyyy-MM-dd") : String(v == null ? "" : v).replace(/^'/, "");
  });
  o.hasDoc = !!o.Document;
  delete o.Document;
  return o;
}

function findRes_(t, code) {
  const iC = t.headers.indexOf("Code");
  for (let i = 0; i < t.rows.length; i++) if (String(t.rows[i][iC]) === String(code)) return i;
  throw new Error("No reservation with the code " + code);
}

function newCode_(t, prefix) {
  const A = "ACDEFGHJKMNPQRTUVWXY34679";
  const iC = t.headers.indexOf("Code");
  const used = {};
  t.rows.forEach(r => { used[r[iC]] = 1; });
  let c;
  do { c = prefix || "SV-"; for (let i = 0; i < 6; i++) c += A.charAt(Math.floor(Math.random() * A.length)); } while (used[c]);
  return c;
}

function stamp_(who, what) {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm") + "  " + what + " (" + who + ")";
}

function checkResFields_(f) {
  f["Stay type"] = stayOf_(f["Stay type"]);
  if (f["Stay type"] === STAY_DAY) f["Check out"] = f["Check in"]; // day use: one day, no night
  const missing = RES_REQUIRED.filter(k => !String(f[k] || "").trim());
  if (missing.length) throw new Error("Missing: " + missing.join(", "));
  f["Stay type"] = stayOf_(f["Stay type"]);
  const ci = String(f["Check in"]).slice(0, 10);
  const co = f["Stay type"] === STAY_DAY ? ci : String(f["Check out"]).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ci) || !/^\d{4}-\d{2}-\d{2}$/.test(co)) throw new Error("Check-in and check-out must be dates.");
  if (f["Stay type"] === STAY_NIGHT && co <= ci) throw new Error("Check-out must be after check-in.");
  f["Check in"] = ci; f["Check out"] = co;
  f.Rooms = String(Math.max(1, Math.round(Number(f.Rooms) || 1)));
  f.Guests = String(Math.max(1, Math.round(Number(f.Guests) || 1)));
  if (Number(f.Guests) > MAX_GUESTS_PER_ROOM * Number(f.Rooms)) throw new Error("TOO_MANY_GUESTS");
}

// Writes one reservation row; values for columns not given stay empty
function resRow_(t, values) {
  return t.headers.map(h => {
    const v = values[h];
    if (v === undefined || v === null) return "";
    return v instanceof Date || typeof v === "number" || h === "Document" || h === "History" ? v : text_(String(v));
  });
}

function appendHistory_(t, i, line) {
  const hc = t.headers.indexOf("History");
  const old = String(t.rows[i][hc] || "");
  const next = (old ? old + "\n" : "") + line;
  t.rows[i][hc] = next;
  t.sheet.getRange((t.first || 2) + i, hc + 1).setValue(next); // t.first: tables read from a later row (only the recent ones)
}

function setCells_(t, i, values) {
  Object.keys(values).forEach(h => {
    const c = t.headers.indexOf(h);
    if (c < 0) return;
    const v = values[h];
    const out = v instanceof Date || typeof v === "number" ? v : text_(String(v));
    t.rows[i][c] = v;
    t.sheet.getRange((t.first || 2) + i, c + 1).setValue(out);
  });
}

/* ---------- ID documents ---------- */
// Saves an uploaded ID document (photo or PDF) in the private folder and returns its Drive id
function saveDoc_(doc, code, fullName) {
  const types = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
  if (!doc || !doc.data || !types[doc.mime]) throw new Error("DOC_REQUIRED");
  const bytes = Utilities.base64Decode(String(doc.data));
  if (bytes.length > 6 * 1024 * 1024) throw new Error("DOC_TOO_LARGE");
  const props = PropertiesService.getScriptProperties();
  let folder = null;
  try { folder = DriveApp.getFolderById(props.getProperty("DOC_FOLDER_ID")); } catch (err) {}
  if (!folder) {
    folder = DriveApp.createFolder("Selam Village guest ID documents (private)");
    props.setProperty("DOC_FOLDER_ID", folder.getId());
  }
  const name = (code + " " + String(fullName || "")).replace(/[^\w\- ]+/g, "").trim().slice(0, 80) + "." + types[doc.mime];
  return folder.createFile(Utilities.newBlob(bytes, doc.mime, name)).getId();
}

function getDoc_(data) {
  const t = resTable_();
  const row = t.rows[findRes_(t, data.code)];
  const id = row[t.headers.indexOf("Document")];
  if (!id) throw new Error("This reservation has no document.");
  const file = DriveApp.getFileById(String(id));
  const blob = file.getBlob();
  return { mime: blob.getContentType(), name: file.getName(), data: Utilities.base64Encode(blob.getBytes()) };
}

/* ---------- Booking from the website (rooms.html) ---------- */
// Pay now with telebirr → "Awaiting payment" (room held), confirmed when telebirr says it is paid.
// Pay at the hotel → "Pending" until staff confirm it.
function webReservation_(data) {
  if (data.website) return json_({ ok: true }); // spam trap
  const fields = Array.isArray(data.fields) ? data.fields : [];
  const settings = roomSettings_();
  const tb = telebirrConfig_();
  let res, payOnline = false, holdMinutes = settings.holdMinutes;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = {};
    fields.forEach(([label, value]) => {
      const col = RES_FROM_WEB[label] || label;
      if (RES_EDITABLE.indexOf(col) >= 0 && value !== "-") f[col] = String(value).slice(0, 1000);
    });
    f.Language = data.lang === "am" ? "Amharic" : "English";
    checkResFields_(f);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.Email || "")) throw new Error("A valid email is required.");
    if (f["Check in"] < addDays_(todayIso_(), -1)) throw new Error("PAST_DATE");
    const type = typeKey_(f["Room type"]);
    if (!type) throw new Error("Please choose a room type.");
    f["Room type"] = ROOM_TYPES[type];
    const t = resTable_();
    const days = staySlots_(f["Check in"], f["Check out"], f["Stay type"]);
    if (freeCount_(settings, holdingStays_(t), type, days, "") < Number(f.Rooms)) throw new Error("NO_ROOMS");
    const price = priceOf_(settings, type, f["Stay type"], f["Check in"], f["Check out"], Number(f.Rooms));
    payOnline = data.payment === "telebirr" && tb.mode !== "off" && price > 0 && pricesShown_().rooms;
    const code = newCode_(t);
    const docId = saveDoc_(data.doc, code, f["Full name"]);
    const values = Object.assign({}, f, {
      Received: new Date(), Code: code, Source: "Website", Price: price || "", Paid: "",
      Status: payOnline ? "Awaiting payment" : "Pending", Payment: payOnline ? "telebirr" : "At the hotel",
      "Payment ref": payOnline ? code.replace(/-/g, "") + Date.now().toString(36).toUpperCase() : "",
      "Hold until": payOnline ? new Date(Date.now() + holdMinutes * 60000) : "",
      Document: docId, "Created by": "Website",
      History: stamp_("guest", "Booked on the website" + (payOnline ? ", paying with telebirr" : ", paying at the hotel")),
    });
    const row = resRow_(t, values);
    t.sheet.appendRow(row);
    res = resObj_(t.headers, row, t.sheet.getLastRow());
  } catch (err) {
    return json_({ ok: false, error: err.message || String(err) });
  } finally {
    lock.releaseLock();
  }

  if (payOnline) {
    // Send the guest to telebirr's payment page
    const site = String(data.site || "").replace(/[?#].*$/, "").replace(/[^/]*$/, "");
    const back = site + "booking.html?code=" + encodeURIComponent(res.Code);
    try {
      const notify = ScriptApp.getService().getUrl() + "?action=telebirrNotify";
      const url = tbCreateCheckout_(tb, res["Payment ref"], "Selam Village room " + res.Code, Number(res.Price).toFixed(2), notify, back, holdMinutes);
      return json_({ ok: true, code: res.Code, payUrl: url });
    } catch (err) {
      // telebirr is not answering: keep the booking as a normal request, to be paid at the hotel
      console.error(err);
      const t = resTable_();
      const i = findRes_(t, res.Code);
      setCells_(t, i, { Status: "Pending", Payment: "At the hotel", "Hold until": "" });
      appendHistory_(t, i, stamp_("system", "telebirr did not answer (" + String(err.message || err).slice(0, 120) + "); changed to pay at the hotel"));
      res = resObj_(t.headers, t.rows[i], i + 2);
      notifyNewBooking_(res, false);
      if (SEND_CONFIRMATION) try { sendConfirmation_(data, fields, res.Email, NOTIFY_EMAIL || Session.getEffectiveUser().getEmail()); } catch (e2) { console.error(e2); }
      return json_({ ok: true, code: res.Code, payError: true });
    }
  }
  notifyNewBooking_(res, false);
  if (SEND_CONFIRMATION) try { sendConfirmation_(data, fields, res.Email, NOTIFY_EMAIL || Session.getEffectiveUser().getEmail()); } catch (err) { console.error(err); }
  return json_({ ok: true, code: res.Code });
}

// Email to the owner about a new website booking
function notifyNewBooking_(res, paid) {
  try {
    MailApp.sendEmail({
      to: NOTIFY_EMAIL || Session.getEffectiveUser().getEmail(), name: "Selam Village website", replyTo: res.Email,
      subject: (paid ? "PAID room booking: " : "New room booking: ") + res["Full name"] + " | " + res["Check in"] +
        (stayOf_(res["Stay type"]) === STAY_DAY ? " (day package)" : " → " + res["Check out"]) + " (" + res.Code + ")",
      body: (paid
        ? "A room was booked and paid with telebirr on the website. It is confirmed and the guest has been emailed their QR code.\n\n"
        : "A new room booking request was sent from the website. It is marked Pending: open the admin page, Rooms, to confirm it and send the guest's QR code.\n\n") +
        RES_EDITABLE.filter(h => res[h]).map(h => h + ": " + res[h]).join("\n") + "\nCode: " + res.Code + "\nID document: on the admin page",
    });
  } catch (err) { console.error(err); }
}

/* ---------- Payment status (booking.html) and the telebirr callback ---------- */
function bookingStatus_(code) {
  try {
    let t = resTable_();
    let i = findRes_(t, code);
    let res = resObj_(t.headers, t.rows[i], i + 2);
    if (res.Status === "Awaiting payment") {
      settlePayment_(res.Code);
      t = resTable_();
      i = findRes_(t, code);
      res = resObj_(t.headers, t.rows[i], i + 2);
    }
    const s = roomSettings_();
    return {
      ok: true, code: res.Code, status: res.Status, name: String(res["Full name"]).split(" ")[0], stay: stayOf_(res["Stay type"]),
      roomType: res["Room type"], checkIn: res["Check in"], checkOut: res["Check out"], rooms: res.Rooms, guests: res.Guests,
      price: pricesShown_().rooms || Number(res.Paid) > 0 ? res.Price : "", paid: res.Paid, payment: res.Payment, holdUntil: res["Hold until"], email: res.Email.replace(/^(.).*(@.*)$/, "$1…$2"),
      dayHours: s.dayHours, checkInTime: s.checkIn, checkOutTime: s.checkOut,
    };
  } catch (err) {
    return { ok: false, error: "NOT_FOUND" };
  }
}

// Checks an "Awaiting payment" booking with telebirr and confirms or cancels it. Safe to call many times.
function settlePayment_(code) {
  const tb = telebirrConfig_();
  let q = null;
  const t0 = resTable_();
  const i0 = findRes_(t0, code);
  const r0 = resObj_(t0.headers, t0.rows[i0], 0);
  if (r0.Status !== "Awaiting payment") return;
  if (!q && tb.ready && r0["Payment ref"]) { // (also after online payment was switched off: a payment already started still counts)
    try { q = tbQueryOrder_(tb, r0["Payment ref"]); } catch (err) { console.error(err); return; } // ask again next time
  }
  const hold = t0.rows[i0][t0.headers.indexOf("Hold until")];
  const holdMs = hold instanceof Date ? hold.getTime() : Date.parse(hold);
  const expired = holdMs > 0 && holdMs < Date.now() - 5 * 60000; // 5 minutes' grace after the hold ends
  if (!q && expired) q = { paid: false, failed: false, status: "" };
  if (!q || (!q.paid && !q.failed && !expired)) return;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let res, confirmed = false;
  try {
    const t = resTable_();
    const i = findRes_(t, code);
    res = resObj_(t.headers, t.rows[i], i + 2);
    if (res.Status !== "Awaiting payment") return; // already settled by another call
    if (q.paid) {
      const amount = Number(q.amount || res.Price);
      const short = amount + 0.01 < Number(res.Price);
      setCells_(t, i, { Status: short ? "Pending" : "Confirmed", Paid: amount, "Hold until": "" });
      appendHistory_(t, i, stamp_("telebirr", "Paid " + amount + " ETB" + (q.transId ? " (transaction " + q.transId + ")" : "") +
        (short ? ". LESS than the price of " + res.Price + " ETB: check before confirming" : ". Confirmed")));
      confirmed = !short;
    } else {
      setCells_(t, i, { Status: "Cancelled", "Hold until": "" });
      appendHistory_(t, i, stamp_("telebirr", q.failed ? "Payment failed or cancelled (" + q.status + ")" : "Not paid in time"));
    }
    res = resObj_(t.headers, t.rows[i], i + 2);
  } finally {
    lock.releaseLock();
  }
  if (q.paid) {
    notifyNewBooking_(res, confirmed);
    if (confirmed) try { sendQr_({ code: res.Code }, { name: "system" }, res); } catch (err) { console.error(err); }
  }
}

// telebirr calls this when a payment finishes. The message itself is not trusted: we ask telebirr (queryOrder).
function telebirrNotify_(data) {
  try {
    const ref = String((data && (data.merch_order_id || (data.biz_content && data.biz_content.merch_order_id))) || "");
    if (/^TP/.test(ref)) { tablePayStatus_(ref); return json_({ code: "0", msg: "success" }); } // telebirr at the table (Floor.gs)
    if (ref) {
      const t = resTable_();
      const iRef = t.headers.indexOf("Payment ref"), iC = t.headers.indexOf("Code");
      const row = t.rows.filter(r => String(r[iRef]) === ref)[0];
      if (row) settlePayment_(String(row[iC]));
      else {
        const f = foodTable_();
        const fr = f.rows.filter(r => String(r[f.headers.indexOf("Payment ref")]) === ref)[0];
        if (fr) settleFoodPayment_(String(fr[f.headers.indexOf("Code")]));
      }
    }
  } catch (err) { console.error(err); }
  return json_({ code: "0", msg: "success" });
}


/* ---------- Staff: list, create, edit, status ---------- */
function listRes_() {
  const t = resTable_();
  return t.rows.map((r, i) => resObj_(t.headers, r, i + 2)).reverse().slice(0, 3000);
}

// New reservation made by staff (Confirmed straight away), or changes to an existing one
function saveRes_(data, who) {
  const input = data.fields || {};
  const settings = roomSettings_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = resTable_();
    const isNew = !data.code;
    const i = isNew ? -1 : findRes_(t, data.code);
    const f = {};
    if (!isNew) t.headers.forEach((h, j) => { const v = t.rows[i][j]; f[h] = v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd") : String(v); });
    const changed = [];
    // Only the admin sets prices (Room settings) and may change one booking's price; everyone else gets the list price
    const admin = who.role === "admin";
    RES_EDITABLE.forEach(k => {
      if (input[k] == null || (k === "Price" && !admin) || k === "Paid") return; // Paid follows the payment choice (below)
      const v = String(input[k]).trim().slice(0, 1000);
      if (v !== (f[k] || "")) { f[k] = v; changed.push(k); }
    });
    checkResFields_(f);
    const type = typeKey_(f["Room type"]);
    if (type) f["Room type"] = ROOM_TYPES[type];
    // Enough free rooms? (staff can still go ahead after a warning)
    if (type && !data.force && (isNew || changed.some(k => ["Stay type", "Room type", "Check in", "Check out", "Rooms"].indexOf(k) >= 0))) {
      const free = freeCount_(settings, holdingStays_(t), type, staySlots_(f["Check in"], f["Check out"], f["Stay type"]), isNew ? "" : data.code);
      if (free < Number(f.Rooms)) throw new Error("NO_ROOMS:" + free);
    }
    if (f["Room number"] && (isNew || changed.indexOf("Room number") >= 0 || changed.some(k => ["Stay type", "Check in", "Check out"].indexOf(k) >= 0)))
      checkRoomNos_(f["Room number"], f, isNew ? "" : data.code);
    const stayChanged = changed.some(k => ["Stay type", "Room type", "Check in", "Check out", "Rooms"].indexOf(k) >= 0);
    if (type && (!f.Price || (!admin && (isNew || stayChanged)))) {
      const list = priceOf_(settings, type, f["Stay type"], f["Check in"], f["Check out"], Number(f.Rooms));
      const was = f.Price;
      f.Price = list ? String(list) : "";
      if (!isNew && f.Price !== was && changed.indexOf("Price") < 0) changed.push("Price");
    }

    // Staff choose how the guest paid, not an amount: Cash or telebirr = the full price is paid; "At the hotel" = not paid yet
    if (isNew || changed.indexOf("Payment") >= 0 || changed.indexOf("Price") >= 0) {
      const was = String(f.Paid || "");
      if (["Cash", "telebirr"].indexOf(f.Payment) >= 0) f.Paid = String(f.Price || "");
      else if (!f.Payment || f.Payment === "At the hotel") { f.Payment = "At the hotel"; f.Paid = ""; }
      if (!isNew && String(f.Paid || "") !== was && changed.indexOf("Paid") < 0) changed.push("Paid");
    }

    if (isNew) {
      const code = newCode_(t);
      const docId = saveDoc_(data.doc, code, f["Full name"]);
      const values = Object.assign({}, f, {
        Received: new Date(), Status: "Confirmed", Code: code, Source: "Reception", Document: docId,
        Language: f.Language || "English", Payment: f.Payment || "At the hotel", "Created by": who.name,
        History: stamp_(who.name, "Created and confirmed"),
      });
      const row = resRow_(t, values);
      t.sheet.appendRow(row);
      return resObj_(t.headers, row, t.sheet.getLastRow());
    }
    if (data.doc) { f.Document = saveDoc_(data.doc, data.code, f["Full name"]); changed.push("ID document"); }
    if (!changed.length) return resObj_(t.headers, t.rows[i], i + 2);
    const values = {};
    RES_EDITABLE.forEach(k => { values[k] = f[k] || ""; });
    if (data.doc) values.Document = f.Document;
    setCells_(t, i, values);
    appendHistory_(t, i, stamp_(who.name, "Changed " + changed.join(", ")));
    return resObj_(t.headers, t.rows[i], i + 2);
  } finally {
    lock.releaseLock();
  }
}

// Confirm / check in / check out / cancel. Confirming emails the guest their QR code.
function setResStatus_(data, who) {
  const status = String(data.status || "");
  if (RES_STATUSES.indexOf(status) < 0 || status === "Awaiting payment") throw new Error("Unknown status");
  let res;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = resTable_();
    const i = findRes_(t, data.code);
    const current = String(t.rows[i][t.headers.indexOf("Status")]);
    // Once a booking is confirmed (or the guest is in), only the owner can cancel it
    if (status === "Cancelled" && ["Confirmed", "Checked in", "Checked out"].indexOf(current) >= 0 && who.role !== "admin") throw new Error("OWNER_CANCEL");
    // A booking made on the website is approved only through the check in "Online applications" (approveRes_)
    if (status === "Confirmed" && current === "Pending" && String(t.rows[i][t.headers.indexOf("Source")]) === "Website") throw new Error("Check this online application under Rooms → Online applications to approve it.");
    const values = { Status: status, "Hold until": "" };
    if (data.roomNumber != null) values["Room number"] = String(data.roomNumber).trim().slice(0, 40);
    // A new room number, or a cancelled / finished booking brought back: its room must still be free
    if (RES_HOLDING.indexOf(status) >= 0) {
      const cur = resObj_(t.headers, t.rows[i], i + 2);
      const no = values["Room number"] != null ? values["Room number"] : cur["Room number"];
      if (no && (no !== cur["Room number"] || RES_HOLDING.indexOf(current) < 0)) checkRoomNos_(no, cur, cur.Code);
    }
    if (data.paid != null && data.paid !== "") values.Paid = Number(data.paid) || 0;
    setCells_(t, i, values);
    appendHistory_(t, i, stamp_(who.name, status + (data.roomNumber ? ", room " + data.roomNumber : "") + (values.Paid ? ", paid " + values.Paid + " ETB" : "")));
    res = resObj_(t.headers, t.rows[i], i + 2);
  } finally {
    lock.releaseLock();
  }
  let emailed = false;
  if (status === "Confirmed") emailed = sendQr_({ code: res.Code, qr: data.qr }, who, res);
  return { reservation: res, emailed: emailed };
}

// Refusing an online application: the staff tick the reasons (and may write one), the booking is cancelled,
// the room is freed and the guest gets an email with the reasons, in the language they booked in.
const REFUSE_REASONS = {
  rooms: ["No room is free for the dates you asked for.", "ለጠየቁት ቀናት ክፍት ክፍል የለም።"],
  id: ["The ID document is missing, cannot be read, or does not match the name on the booking.", "የመታወቂያ ሰነዱ አልተላከም፣ አይነበብም፣ ወይም ከቦታ ማስያዣው ስም ጋር አይመሳሰልም።"],
  contact: ["We could not reach you on the phone number you gave.", "በሰጡን ስልክ ቁጥር ልናገኝዎ አልቻልንም።"],
  details: ["Some booking details are missing or not correct.", "አንዳንድ የቦታ ማስያዣ መረጃዎች የጎደሉ ወይም ትክክል ያልሆኑ ናቸው።"],
  guests: ["There are more guests than the rooms booked allow (at most 2 per room).", "እንግዶቹ ከተያዙት ክፍሎች አቅም በላይ ናቸው (በአንድ ክፍል ቢበዛ 2)።"],
  payment: ["The payment could not be confirmed.", "ክፍያው ሊረጋገጥ አልቻለም።"],
};
function refuseRes_(data, who) {
  const keys = (Array.isArray(data.reasons) ? data.reasons : []).map(String).filter(k => REFUSE_REASONS[k]);
  const other = String(data.other || "").trim().slice(0, 500);
  if (!keys.length && !other) throw new Error("REFUSE_REASON");
  let res;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = resTable_();
    const i = findRes_(t, data.code);
    const current = String(t.rows[i][t.headers.indexOf("Status")]);
    if (current !== "Pending") throw new Error("REFUSE_NOT_PENDING");
    const reason = keys.map(k => REFUSE_REASONS[k][0]).concat(other ? [other] : []).join(" | ");
    setCells_(t, i, { Status: "Cancelled", "Hold until": "", "Refusal reason": text_(reason) });
    appendHistory_(t, i, stamp_(who.name, "Refused: " + reason));
    res = resObj_(t.headers, t.rows[i], i + 2);
  } finally {
    lock.releaseLock();
  }
  let emailed = false;
  if (data.email !== false && EMAIL_RE_.test(String(res.Email || ""))) {
    try { refuseMail_(res, keys, other); emailed = true; } catch (err) { console.error(err); }
    if (emailed) {
      const t = resTable_();
      appendHistory_(t, findRes_(t, res.Code), stamp_(who.name, "Refusal emailed to " + res.Email));
      res = resObj_(t.headers, t.rows[findRes_(t, res.Code)], findRes_(t, res.Code) + 2);
    }
  }
  return { reservation: res, emailed: emailed };
}
const EMAIL_RE_ = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function refuseMail_(res, keys, other) {
  const am = String(res.Language) === "Amharic";
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const reasons = keys.map(k => REFUSE_REASONS[k][am ? 1 : 0]).concat(other ? [other] : []);
  const day = String(res["Stay type"]) === STAY_DAY;
  const stay = day ? res["Check in"] : res["Check in"] + " → " + res["Check out"];
  const T = am ? {
    subject: "ሰላም ቪሌጅ፤ የክፍል ጥያቄዎ አልተቀበልንም (" + res.Code + ")",
    hello: "ጤና ይስጥልኝ " + res["Full name"] + "፣",
    intro: "ሰላም ቪሌጅን ስለመረጡ እናመሰግናለን። ይቅርታ፣ የክፍል ጥያቄዎን (" + res.Code + "፣ " + stay + ") ልንቀበለው አልቻልንም።",
    why: "ምክንያት፤",
    next: "ምንም ክፍያ አልተወሰደም። ችግሩን ካስተካከሉ በኋላ በድረ ገጻችን እንደገና ቦታ ማስያዝ ወይም ሊደውሉልን ይችላሉ፤ " + BUSINESS_PHONE,
    bye: "ከሰላምታ ጋር፣\nሰላም ቪሌጅ", site: "እንደገና ቦታ ያስይዙ",
  } : {
    subject: "Selam Village: we could not accept your room request (" + res.Code + ")",
    hello: "Dear " + res["Full name"] + ",",
    intro: "Thank you for choosing Selam Village. We are sorry, but we could not accept your room request (" + res.Code + ", " + stay + ").",
    why: "Reason:",
    next: "Nothing has been charged. You are welcome to book again on our website once this is solved, or call us on " + BUSINESS_PHONE + ".",
    bye: "Warm regards,\nSelam Village", site: "Book again",
  };
  const html = '<div style="font-family:Arial,\'Noto Sans Ethiopic\',sans-serif;max-width:560px;margin:0 auto;color:#1b1b1b">' +
    '<div style="background:#8a0303;color:#fff;padding:20px 24px;font-size:20px;font-weight:bold">' + (am ? "ሰላም ቪሌጅ" : "Selam Village") + "</div>" +
    '<div style="padding:24px;border:1px solid #e5e5e5;border-top:0"><p>' + esc(T.hello) + "</p><p>" + esc(T.intro) + "</p>" +
    "<p><b>" + esc(T.why) + "</b></p><ul>" + reasons.map(r => "<li>" + esc(r) + "</li>").join("") + "</ul>" +
    "<p>" + esc(T.next) + "</p>" +
    '<p><a href="https://selamvillage.com/rooms.html" style="display:inline-block;background:#8a0303;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">' + esc(T.site) + "</a></p>" +
    "<p>" + esc(T.bye).replace(/\n/g, "<br>") + "</p></div></div>";
  MailApp.sendEmail({
    to: res.Email, subject: T.subject, htmlBody: html, name: am ? "ሰላም ቪሌጅ" : "Selam Village",
    body: [T.hello, "", T.intro, "", T.why].concat(reasons.map(r => "- " + r)).concat(["", T.next, "https://selamvillage.com/rooms.html", "", T.bye]).join("\n"),
    replyTo: NOTIFY_EMAIL || Session.getEffectiveUser().getEmail(),
  });
}

// Online applications (booked on the website): staff check the guest's details, tick every check and give
// each booked room a number. Only then is the booking approved (Pending → Confirmed, QR code emailed).
// A booking already paid with telebirr is confirmed by the payment; here it only gets checked and its room number.
const RES_CHECKS = ["id", "contact", "stay", "payment"];
function approveRes_(data, who) {
  const checks = Array.isArray(data.checks) ? data.checks.map(String) : [];
  if (RES_CHECKS.some(c => checks.indexOf(c) < 0)) throw new Error("Tick every check before approving.");
  const rooms = (Array.isArray(data.rooms) ? data.rooms : roomList_(data.rooms)).map(v => String(v).trim()).filter(Boolean);
  if (rooms.length !== new Set(rooms).size) throw new Error("The same room number was chosen twice.");
  let res, wasPending;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = resTable_();
    const i = findRes_(t, data.code);
    const cur = resObj_(t.headers, t.rows[i], i + 2);
    wasPending = cur.Status === "Pending";
    if (!wasPending && !(cur.Status === "Confirmed" && !cur["Room number"])) throw new Error("This booking is no longer waiting for approval (" + cur.Status + ").");
    const need = Math.max(1, Number(cur.Rooms) || 1);
    if (rooms.length !== need) throw new Error("Give a room number for each of the " + need + " room" + (need === 1 ? "" : "s") + " booked.");
    const free = freeRoomNumbers_({ type: cur["Room type"], stay: cur["Stay type"], ci: cur["Check in"], co: cur["Check out"], exclude: cur.Code });
    const busy = rooms.filter(no => free.indexOf(no) < 0);
    if (busy.length) throw new Error("Room " + busy.join(", ") + " is not free for these dates. Choose another.");
    setCells_(t, i, { Status: "Confirmed", "Hold until": "", "Room number": rooms.join(", ") });
    appendHistory_(t, i, stamp_(who.name, (wasPending ? "Approved" : "Checked") + " after checking ID, contact details, stay and payment; room " + rooms.join(", ")));
    res = resObj_(t.headers, t.rows[i], i + 2);
  } finally {
    lock.releaseLock();
  }
  const emailed = wasPending ? sendQr_({ code: res.Code, qr: data.qr }, who, res) : false;
  return { reservation: res, emailed: emailed };
}

// QR code image of a booking code (GIF, drawn with QRCode.gs)
function qrBlob_(code) {
  const q = qrcode(0, "M");
  q.addData(code);
  q.make();
  return Utilities.newBlob(Utilities.base64Decode(q.createDataURL(8, 32).split(",")[1]), "image/gif", code + ".gif");
}

// Emails the guest their QR code
function sendQr_(data, who, res) {
  if (!res) { const t = resTable_(); const i = findRes_(t, data.code); res = resObj_(t.headers, t.rows[i], i + 2); }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(res.Email || "")) return false;
  const am = res.Language === "Amharic";
  const day = stayOf_(res["Stay type"]) === STAY_DAY;
  const s = roomSettings_();
  const qr = data.qr ? Utilities.newBlob(Utilities.base64Decode(String(data.qr)), "image/png", res.Code + ".png") : qrBlob_(res.Code);
  const esc = v => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const money = v => (v !== "" && v != null ? Number(v).toLocaleString("en-US") + " ETB" : "");
  const showPrice = pricesShown_().rooms || Number(res.Paid) > 0;
  const T = am ? {
    subject: "ሰላም ቪሌጅ፤ ክፍልዎ ተረጋግጧል (" + res.Code + ")",
    hello: "ጤና ይስጥልኝ " + res["Full name"] + "፣",
    intro: "ክፍልዎ ተረጋግጧል። ሲደርሱ ይህንን QR ኮድ ለእንግዳ መቀበያ ያሳዩ (በስልክዎ ወይም በታተመ ወረቀት)።",
    rows: [["የማስያዣ ኮድ", res.Code], ["ጥቅል", day ? "የቀን ጥቅል (" + etTime_(s.dayHours) + ")" : "የአዳር ጥቅል"],
      [day ? "ቀን" : "መግቢያ", etDate_(res["Check in"]) + (day ? "" : " · " + etTime_(s.checkIn) + " ጀምሮ")], [day ? "" : "መውጫ", day ? "" : etDate_(res["Check out"]) + " · እስከ " + etTime_(s.checkOut)],
      ["ክፍል", res["Room number"] ? "ቁ. " + res["Room number"] : ""], ["እንግዶች", res.Guests],
      ["ዋጋ", showPrice ? money(res.Price) : ""], ["የተከፈለ", money(res.Paid) + (res.Paid && res.Payment === "telebirr" ? " (ቴሌብር)" : "")]],
    contact: "ለማንኛውም ጥያቄ ይደውሉልን፤ " + BUSINESS_PHONE, bye: "ከሰላምታ ጋር፣ ሰላም ቪሌጅ",
  } : {
    subject: "Selam Village: your room is confirmed (" + res.Code + ")",
    hello: "Dear " + res["Full name"] + ",",
    intro: "Your room is confirmed. Please show this QR code at reception when you arrive (on your phone or printed).",
    rows: [["Booking code", res.Code], ["Package", day ? "Day package (" + s.dayHours + ")" : "Night package"],
      [day ? "Date" : "Check in", res["Check in"] + (day ? "" : " · from " + s.checkIn)], [day ? "" : "Check out", day ? "" : res["Check out"] + " · by " + s.checkOut],
      ["Room", res["Room number"] ? "No. " + res["Room number"] : ""], ["Guests", res.Guests],
      ["Price", showPrice ? money(res.Price) : ""], ["Paid", money(res.Paid) + (res.Paid && res.Payment === "telebirr" ? " (telebirr)" : "")]],
    contact: "Questions? Call us on " + BUSINESS_PHONE, bye: "Warm regards, Selam Village",
  };
  const shownRows = T.rows.filter(r => r[0] && r[1] && String(r[1]).trim());
  const rows = shownRows.map(([k, v]) => '<tr><td style="padding:6px 12px 6px 0;color:#666">' + esc(k) + '</td><td style="padding:6px 0"><b>' + esc(v) + "</b></td></tr>").join("");
  const html = '<div style="font-family:Arial,\'Noto Sans Ethiopic\',sans-serif;max-width:560px;margin:0 auto;color:#1b1b1b">' +
    '<div style="background:#8a0303;color:#fff;padding:20px 24px;font-size:20px;font-weight:bold">' + (am ? "ሰላም ቪሌጅ" : "Selam Village") + "</div>" +
    '<div style="padding:24px;border:1px solid #e5e5e5;border-top:0"><p>' + esc(T.hello) + "</p><p>" + esc(T.intro) + "</p>" +
    '<p style="text-align:center"><img src="cid:qr" width="240" height="240" alt="' + esc(res.Code) + '"><br><b style="font-size:20px;letter-spacing:2px">' + esc(res.Code) + "</b></p>" +
    '<table style="border-collapse:collapse;font-size:14px">' + rows + "</table>" +
    "<p>" + esc(T.contact) + "</p><p>" + esc(T.bye) + "</p></div></div>";
  MailApp.sendEmail({
    to: res.Email, subject: T.subject, htmlBody: html,
    body: [T.hello, "", T.intro, ""].concat(shownRows.map(r => r[0] + ": " + r[1])).concat(["", T.contact, T.bye]).join("\n"),
    inlineImages: { qr: qr }, attachments: [qr], name: am ? "ሰላም ቪሌጅ" : "Selam Village",
    replyTo: NOTIFY_EMAIL || Session.getEffectiveUser().getEmail(),
  });
  const t = resTable_();
  appendHistory_(t, findRes_(t, res.Code), stamp_(who.name, "QR code emailed to " + res.Email));
  return true;
}

/* ---------- Room analytics (owner Overview) ---------- */
function roomStats_(keys) {
  const settings = roomSettings_();
  const t = resTable_();
  const all = t.rows.map((r, i) => resObj_(t.headers, r, i + 2));
  const first = keys[0], last = keys[keys.length - 1];
  const sold = ["Confirmed", "Checked in", "Checked out"];
  const perDay = keys.map(d => ({ day: d, inService: settings.rooms.filter(r => !roomOut_(r, d)).length, occupied: 0, value: 0 }));
  const idx = {};
  keys.forEach((d, i) => { idx[d] = i; });
  const add = (o, k, n) => { o[k] = (o[k] || 0) + (n || 1); };
  const byStay = {}, byType = {}, byPayment = {}, bySource = {};
  let bookings = 0, roomNights = 0, dayUses = 0, value = 0, paid = 0, paidOnline = 0, cancelled = 0, nights = 0, overnight = 0;
  all.forEach(r => {
    const received = String(r.Received).slice(0, 10);
    const inPeriod = received >= first && received <= last;
    if (inPeriod && r.Status === "Cancelled") cancelled++;
    if (sold.indexOf(r.Status) >= 0) {
      const rooms = Math.max(1, Number(r.Rooms) || 1);
      stayDays_(r["Check in"], r["Check out"], stayOf_(r["Stay type"])).forEach(d => { if (idx[d] != null) perDay[idx[d]].occupied += rooms; });
      if (inPeriod) {
        bookings++;
        const price = Number(r.Price) || 0, pd = Number(r.Paid) || 0;
        value += price; paid += pd;
        if (r.Payment === "telebirr") paidOnline += pd;
        if (idx[received] != null) perDay[idx[received]].value += price;
        const stay = stayOf_(r["Stay type"]);
        add(byStay, stay);
        add(byType, r["Room type"] || "Not set");
        add(byPayment, r.Payment || "At the hotel");
        add(bySource, r.Source || "Website");
        if (stay === STAY_DAY) dayUses += rooms; else { const n = nightsOf_(r["Check in"], r["Check out"]); roomNights += n * rooms; nights += n; overnight++; }
      }
    }
  });
  const capacity = perDay.reduce((n, d) => n + d.inService, 0);
  const occupied = perDay.reduce((n, d) => n + Math.min(d.occupied, d.inService), 0);
  const today = todayIso_();
  const pairs = o => Object.keys(o).map(k => [k, o[k]]).sort((a, b) => b[1] - a[1]);
  return {
    totalRooms: settings.rooms.length, outOfService: settings.rooms.filter(r => roomOut_(r, today)).length,
    occupancy: capacity ? Math.round((occupied / capacity) * 1000) / 10 : 0,
    bookings, roomNights, dayUses, value, paid, paidOnline, cancelled, avgNights: overnight ? Math.round((nights / overnight) * 10) / 10 : 0,
    perDay: perDay.map(d => ({ day: d.day, inService: d.inService, occupied: Math.min(d.occupied, d.inService),
      pct: d.inService ? Math.round((Math.min(d.occupied, d.inService) / d.inService) * 1000) / 10 : 0, value: d.value })),
    byStay: pairs(byStay), byType: pairs(byType), byPayment: pairs(byPayment), bySource: pairs(bySource),
  };
}

/* ======================================================================
 * Translation (admin page): Amharic ⇄ English with Google Translate (LanguageApp, free in Apps Script)
 * ==================================================================== */
function translate_(data) {
  const target = data.target === "am" ? "am" : "en";
  const cache = CacheService.getScriptCache();
  return (Array.isArray(data.texts) ? data.texts : []).slice(0, 60).map(v => {
    const s = String(v == null ? "" : v);
    if (!s.trim() || /^[\d\s+\-.,:/()@]*$/.test(s)) return s; // nothing to translate (numbers, dates, phones)
    const key = "tr:" + target + ":" + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8));
    const hit = cache.get(key);
    if (hit != null) return hit;
    let out = s;
    try { out = LanguageApp.translate(s.slice(0, 4000), "", target); } catch (err) { console.error(err); }
    try { cache.put(key, out, 21600); } catch (err) {}
    return out;
  });
}

/* ======================================================================
 * Online food orders (menu.html → kitchen screen on the admin page)
 * Prices always come from the Menu sheet, never from the visitor's browser.
 * ==================================================================== */
const FOOD_SHEET = "Food orders";
const FOOD_HEADERS = ["Received", "Status", "Code", "Type", "Name", "Phone", "Address", "Table", "Items", "Items data",
  "Subtotal", "Delivery fee", "Total", "Payment", "Paid", "Payment ref", "Hold until", "Notes", "Language", "Handled by", "History", "Stock"];
const FOOD_STATUSES = ["Awaiting payment", "New", "Preparing", "Ready", "Out for delivery", "Completed", "Rejected", "Cancelled"];
const FOOD_TYPES = { pickup: "Pickup", delivery: "Delivery", dinein: "Dine-in" };

function foodSettings_() {
  const def = { open: false, pickup: true, delivery: false, dineIn: false, deliveryFee: 0, minOrder: 0, prepMinutes: 30,
    deliveryArea: "", hours: "", cash: true, from: "", until: "21:00", veganDays: [3, 5], veganDates: [] };
  try {
    const saved = JSON.parse(PropertiesService.getScriptProperties().getProperty("FOOD_SETTINGS") || "null");
    if (saved) return Object.assign(def, saved, { payOnline: telebirrConfig_().mode !== "off" });
  } catch (err) {}
  return Object.assign(def, { payOnline: telebirrConfig_().mode !== "off" });
}

// "9:00" / "21:00" → "09:00" / "21:00"; anything else → "" (no limit)
function hhmm_(v) {
  const m = String(v || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  return m && +m[1] < 24 && +m[2] < 60 ? ("0" + m[1]).slice(-2) + ":" + m[2] : "";
}
const isVegan_ = it => it.cat === "vegan" || it.tag === "vegan";

// What online ordering looks like right now, in the hotel's time zone:
// open until the last-order time, and on fasting days (e.g. Wednesday and Friday, plus special dates) vegan dishes only
function foodNow_(s) {
  s = s || foodSettings_();
  const tz = Session.getScriptTimeZone(), now = new Date();
  const hm = Utilities.formatDate(now, tz, "HH:mm"), iso = Utilities.formatDate(now, tz, "yyyy-MM-dd");
  const dow = Number(Utilities.formatDate(now, tz, "u")); // 1 = Monday … 7 = Sunday
  const special = (s.veganDates || []).filter(d => d.date === iso)[0];
  const inHours = (!s.from || hm >= s.from) && (!s.until || hm < s.until);
  return {
    openNow: !!s.open && inHours, inHours: inHours, from: s.from || "", until: s.until || "",
    veganOnly: !!special || (s.veganDays || []).indexOf(dow) >= 0, veganDay: special ? (special.name || "special") : (s.veganDays || []).indexOf(dow) >= 0 ? "weekday" : "",
  };
}

function saveFoodSettings_(data) {
  const num = v => Math.max(0, Math.round(Number(v) || 0));
  const s = {
    open: !!data.open, pickup: !!data.pickup, delivery: !!data.delivery, dineIn: !!data.dineIn,
    deliveryFee: num(data.deliveryFee), minOrder: num(data.minOrder), prepMinutes: Math.min(240, Math.max(5, num(data.prepMinutes) || 30)),
    deliveryArea: String(data.deliveryArea || "").slice(0, 200), hours: String(data.hours || "").slice(0, 80), cash: data.cash !== false,
    from: hhmm_(data.from), until: hhmm_(data.until),
    veganDays: (Array.isArray(data.veganDays) ? data.veganDays : []).map(Number).filter(d => d >= 1 && d <= 7),
    veganDates: (Array.isArray(data.veganDates) ? data.veganDates : [])
      .filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d.date)).slice(0, 100)
      .map(d => ({ date: d.date, name: String(d.name || "").trim().slice(0, 60) })),
  };
  if (!s.pickup && !s.delivery && !s.dineIn) throw new Error("Choose at least one: pickup, delivery or dine-in.");
  PropertiesService.getScriptProperties().setProperty("FOOD_SETTINGS", JSON.stringify(s));
  CacheService.getScriptCache().remove("menu");
}

function soldOutList_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("SOLD_OUT") || "[]"); } catch (err) { return []; }
}
function setSoldOut_(data) {
  const list = soldOutList_().filter(id => id !== data.id);
  if (data.soldOut) list.push(String(data.id).slice(0, 20));
  PropertiesService.getScriptProperties().setProperty("SOLD_OUT", JSON.stringify(list.slice(0, 400)));
  CacheService.getScriptCache().remove("menu");
}

function foodTable_() {
  ensureCols_(sheet_(FOOD_SHEET, FOOD_HEADERS), FOOD_HEADERS);
  const t = readTable_(FOOD_SHEET);
  return { sheet: t.sheet, headers: t.headers, rows: t.rows };
}

function foodObj_(t, i) {
  const o = resObj_(t.headers, t.rows[i], i + 2);
  delete o.hasDoc;
  try { o.items = JSON.parse(o["Items data"] || "[]"); } catch (err) { o.items = []; }
  delete o["Items data"]; delete o.Stock;
  return o;
}

// Order from menu.html
function webFoodOrder_(data) {
  const o = data.order || {};
  if (o.website) return { ok: true }; // spam trap
  const s = foodSettings_();
  if (!s.open || !pricesShown_().menu) return { ok: false, error: "CLOSED" };
  const now = foodNow_(s);
  if (!now.inHours) return { ok: false, error: "HOURS:" + (now.until || "") };
  const type = FOOD_TYPES[o.type] ? o.type : "";
  if (!type || (type === "pickup" && !s.pickup) || (type === "delivery" && !s.delivery) || (type === "dinein" && !s.dineIn)) return { ok: false, error: "BAD_TYPE" };
  const clip = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const name = clip(o.name, 80), phone = clip(o.phone, 30);
  if (!name || !/\d{6,}/.test(phone.replace(/\D/g, ""))) return { ok: false, error: "DETAILS" };
  if (type === "delivery" && !clip(o.address, 300)) return { ok: false, error: "ADDRESS" };
  if (type === "dinein" && !clip(o.table, 20)) return { ok: false, error: "TABLE" };

  // Items, with prices from the Menu sheet
  const menu = readMenu_(true);
  const sold = soldOutList_();
  const lines = [];
  (Array.isArray(o.items) ? o.items : []).slice(0, 40).forEach(x => {
    const it = menu.items.filter(m => m.id === String(x.id))[0];
    const qty = Math.min(50, Math.max(0, Math.round(Number(x.qty) || 0)));
    if (!it || !qty) return;
    if (!it.order || it.byKg || it.price === "" || sold.indexOf(it.id) >= 0) throw new Error("UNAVAILABLE:" + (it.nameEn || it.nameAm));
    if (now.veganOnly && !isVegan_(it)) throw new Error("VEGAN_ONLY:" + (it.nameEn || it.nameAm));
    lines.push({ id: it.id, en: it.nameEn, am: it.nameAm, qty: qty, price: it.price, sum: qty * it.price });
  });
  if (!lines.length) return { ok: false, error: "EMPTY" };
  const subtotal = lines.reduce((n, l) => n + l.sum, 0);
  if (subtotal < s.minOrder) return { ok: false, error: "MIN_ORDER:" + s.minOrder };
  const fee = type === "delivery" ? s.deliveryFee : 0;
  const total = subtotal + fee;
  const payOnline = o.payment === "telebirr" && s.payOnline && total > 0;
  if (!payOnline && !s.cash) return { ok: false, error: "PAY_ONLINE_ONLY" };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let order;
  try {
    const t = foodTable_();
    const code = newCode_(t, "FO-");
    const tb = telebirrConfig_();
    const values = {
      Received: new Date(), Status: payOnline ? "Awaiting payment" : "New", Code: code, Type: FOOD_TYPES[type], Name: name, Phone: phone,
      Address: type === "delivery" ? clip(o.address, 300) : "", Table: type === "dinein" ? clip(o.table, 20) : "",
      Items: lines.map(l => l.qty + " × " + (l.en || l.am) + (l.am && l.en ? " (" + l.am + ")" : "")).join("\n"),
      "Items data": JSON.stringify(lines), Subtotal: subtotal, "Delivery fee": fee, Total: total,
      Payment: payOnline ? "telebirr" : type === "delivery" ? "Cash on delivery" : type === "dinein" ? "Pay at the table" : "Pay at pickup",
      Paid: "", "Payment ref": payOnline ? code.replace(/-/g, "") + Date.now().toString(36).toUpperCase() : "",
      "Hold until": payOnline ? new Date(Date.now() + 20 * 60000) : "", Notes: clip(o.notes, 500), Language: o.lang === "am" ? "Amharic" : "English",
      History: stamp_("customer", "Ordered online" + (payOnline ? ", paying with telebirr" : "")),
    };
    t.sheet.appendRow(resRow_(t, values));
    const f = foodTable_();
    order = foodObj_(f, t.rows.length);
    if (!payOnline) foodStock_(f, t.rows.length, -1, "customer"); // drinks etc. linked to stock (Floor.gs)
    if (payOnline) {
      const site = String(o.site || "").replace(/[?#].*$/, "").replace(/[^/]*$/, "");
      const back = site + "order.html?code=" + encodeURIComponent(code);
      try {
        const url = tbCreateCheckout_(tb, values["Payment ref"], "Selam Village order " + code, total.toFixed(2),
          ScriptApp.getService().getUrl() + "?action=telebirrNotify", back, 20);
        return { ok: true, code: code, payUrl: url };
      } catch (err) {
        console.error(err);
        const f = foodTable_();
        const i = findRes_(f, code);
        setCells_(f, i, { Status: "Cancelled", "Hold until": "" });
        appendHistory_(f, i, stamp_("system", "telebirr did not answer: order not placed"));
        return { ok: false, error: "PAY_FAILED" };
      }
    }
    return { ok: true, code: code };
  } finally {
    lock.releaseLock();
  }
}

function foodOrderStatus_(code) {
  try {
    let t = foodTable_();
    let i = findRes_(t, code);
    if (String(t.rows[i][1]) === "Awaiting payment") { settleFoodPayment_(code); t = foodTable_(); i = findRes_(t, code); }
    const o = foodObj_(t, i);
    const s = foodSettings_();
    return {
      ok: true, code: o.Code, status: o.Status, type: o.Type, name: String(o.Name).split(" ")[0], items: o.items,
      subtotal: o.Subtotal, fee: o["Delivery fee"], total: o.Total, payment: o.Payment, paid: o.Paid, received: o.Received,
      table: o.Table, prepMinutes: s.prepMinutes,
    };
  } catch (err) {
    return { ok: false, error: "NOT_FOUND" };
  }
}

function settleFoodPayment_(code) {
  const tb = telebirrConfig_();
  const t0 = foodTable_();
  const i0 = findRes_(t0, code);
  const h = name => t0.headers.indexOf(name);
  if (String(t0.rows[i0][h("Status")]) !== "Awaiting payment") return;
  let q = null;
  if (!q && tb.ready && t0.rows[i0][h("Payment ref")]) {
    try { q = tbQueryOrder_(tb, String(t0.rows[i0][h("Payment ref")])); } catch (err) { console.error(err); return; }
  }
  const hold = t0.rows[i0][h("Hold until")];
  const holdMs = hold instanceof Date ? hold.getTime() : Date.parse(hold);
  const expired = holdMs > 0 && holdMs < Date.now() - 5 * 60000;
  if (!q && expired) q = { paid: false, failed: false, status: "" };
  if (!q || (!q.paid && !q.failed && !expired)) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = foodTable_();
    const i = findRes_(t, code);
    if (String(t.rows[i][t.headers.indexOf("Status")]) !== "Awaiting payment") return;
    const total = Number(t.rows[i][t.headers.indexOf("Total")]) || 0;
    if (q.paid) {
      const amount = Number(q.amount || total);
      const short = amount + 0.01 < total;
      setCells_(t, i, { Status: "New", Paid: amount, "Hold until": "" });
      foodStock_(t, i, -1, "telebirr");
      appendHistory_(t, i, stamp_("telebirr", "Paid " + amount + " ETB" + (q.transId ? " (transaction " + q.transId + ")" : "") +
        (short ? ". LESS than the total of " + total + " ETB: check before cooking" : "")));
    } else {
      setCells_(t, i, { Status: "Cancelled", "Hold until": "" });
      appendHistory_(t, i, stamp_("telebirr", q.failed ? "Payment failed or cancelled" : "Not paid in time"));
    }
  } finally {
    lock.releaseLock();
  }
}


// Kitchen screen: open orders plus everything from the last 24 hours
function listFood_() {
  const t = foodTable_();
  const since = Date.now() - 24 * 3600 * 1000;
  const iS = t.headers.indexOf("Status"), iR = t.headers.indexOf("Received");
  const open = ["New", "Preparing", "Ready", "Out for delivery"];
  const orders = [];
  for (let i = t.rows.length - 1; i >= 0 && orders.length < 300; i--) {
    const st = String(t.rows[i][iS]);
    const r = t.rows[i][iR];
    const recent = (r instanceof Date ? r.getTime() : Date.parse(r)) > since;
    if (st === "Awaiting payment") continue;
    if (open.indexOf(st) >= 0 || recent) {
      const o = foodObj_(t, i);
      o.ageMin = r instanceof Date ? Math.round((Date.now() - r.getTime()) / 60000) : 0;
      orders.push(o);
    }
  }
  const menu = readMenu_(false);
  const sold = soldOutList_();
  return {
    orders: orders, settings: foodSettings_(), now: foodNow_(),
    dishes: menu.items.filter(m => m.order && m.show).map(m => ({ id: m.id, en: m.nameEn, am: m.nameAm, cat: m.cat, vegan: isVegan_(m), soldOut: sold.indexOf(m.id) >= 0 })),
  };
}

// Kitchen steps: New → Preparing → Ready → (Out for delivery →) Completed. New orders can be rejected.
// Once the kitchen has accepted an order, only the owner can cancel it.
function setFoodStatus_(data, who) {
  const status = String(data.status || "");
  if (FOOD_STATUSES.indexOf(status) < 0 || status === "Awaiting payment") throw new Error("Unknown status");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = foodTable_();
    const i = findRes_(t, data.code);
    const current = String(t.rows[i][t.headers.indexOf("Status")]);
    if (status === "Rejected" && current !== "New") throw new Error("Only new orders can be rejected.");
    if (status === "Cancelled" && who.role !== "admin") throw new Error("OWNER_CANCEL");
    const values = { Status: status, "Handled by": who.name };
    const payment = String(t.rows[i][t.headers.indexOf("Payment")]);
    if (status === "Completed" && payment !== "telebirr" && !t.rows[i][t.headers.indexOf("Paid")]) values.Paid = Number(t.rows[i][t.headers.indexOf("Total")]) || 0;
    setCells_(t, i, values);
    if (status === "Rejected" || status === "Cancelled") foodStock_(t, i, +1, who.name); // give back the stock taken for it
    const reason = String(data.reason || "").trim().slice(0, 200);
    appendHistory_(t, i, stamp_(who.name, status + (reason ? ": " + reason : "")));
    return foodObj_(t, i);
  } finally {
    lock.releaseLock();
  }
}

// Food numbers for the owner's Overview
function foodStats_(keys) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FOOD_SHEET);
  const perDay = keys.map(d => ({ day: d, orders: 0, value: 0 }));
  const idx = {};
  keys.forEach((d, i) => { idx[d] = i; });
  const dishes = {}, byType = {}, byPayment = {};
  let orders = 0, value = 0, rejected = 0, minutes = 0, timed = 0;
  if (sh && sh.getLastRow() > 1) {
    const t = foodTable_();
    const tz = Session.getScriptTimeZone();
    t.rows.forEach((r, i) => {
      const o = foodObj_(t, i);
      const day = String(o.Received).slice(0, 10);
      if (idx[day] == null) return;
      if (o.Status === "Rejected" || o.Status === "Cancelled") { rejected++; return; }
      if (o.Status === "Awaiting payment") return;
      const total = Number(o.Total) || 0;
      orders++; value += total;
      perDay[idx[day]].orders++; perDay[idx[day]].value += total;
      byType[o.Type] = (byType[o.Type] || 0) + 1;
      byPayment[o.Payment] = (byPayment[o.Payment] || 0) + 1;
      o.items.forEach(l => { const k = l.en || l.am; dishes[k] = (dishes[k] || 0) + l.qty; });
      // time from order to "Ready", from the history
      const m = /(\d{4}-\d{2}-\d{2} \d{2}:\d{2})  Ready/.exec(String(r[t.headers.indexOf("History")]));
      if (m && r[0] instanceof Date) {
        const ready = Date.parse(m[1].replace(" ", "T") + ":00" + Utilities.formatDate(r[0], tz, "XXX"));
        if (ready > r[0].getTime()) { minutes += (ready - r[0].getTime()) / 60000; timed++; }
      }
    });
  }
  const pairs = (o, n) => Object.keys(o).map(k => [k, o[k]]).sort((a, b) => b[1] - a[1]).slice(0, n || 10);
  return { orders, value, rejected, avgReadyMinutes: timed ? Math.round(minutes / timed) : null, perDay,
    topDishes: pairs(dishes, 10), byType: pairs(byType), byPayment: pairs(byPayment) };
}


/* ======================================================================
 * Guest reviews: written on the website (home page), shown there once a staff member publishes them.
 * New reviews wait as "New" so spam or abuse never reaches the website. Staff can reply; the reply is shown too.
 * ==================================================================== */
const REVIEW_SHEET = "Reviews";
const REVIEW_HEADERS = ["ID", "Received", "Status", "Name", "Rating", "Visit", "Review", "Email", "Language", "Reply", "History", "Offers by email"];
const REVIEW_VISITS = ["Restaurant", "Rooms", "Halls & events", "Catering", "Meat supply"];
const REVIEW_STATUSES = ["New", "Published", "Hidden"];

function reviewTable_() {
  const sheet = sheet_(REVIEW_SHEET, REVIEW_HEADERS);
  // columns added in later versions (e.g. "Offers by email") go at the end of an older sheet
  const have = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
  const missing = REVIEW_HEADERS.filter(h => have.indexOf(h) < 0);
  if (missing.length) sheet.getRange(1, have.filter(String).length + 1, 1, missing.length).setValues([missing]).setFontWeight("bold");
  return readTable_(REVIEW_SHEET);
}
function reviewObj_(t, i, withPrivate) {
  const r = t.rows[i], h = n => r[t.headers.indexOf(n)];
  const d = h("Received");
  const o = { id: String(h("ID")), date: d instanceof Date ? Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd") : String(d).slice(0, 10),
    name: String(h("Name")).replace(/^'/, ""), rating: Number(h("Rating")) || 0, visit: String(h("Visit")),
    text: String(h("Review")).replace(/^'/, ""), reply: String(h("Reply") || "").replace(/^'/, ""), lang: String(h("Language")) };
  if (withPrivate) { o.status = String(h("Status")); o.email = String(h("Email")).replace(/^'/, ""); o.history = String(h("History") || ""); }
  return o;
}

function webReview_(data) {
  if (data.website) return { ok: true }; // spam trap filled in: ignore silently
  const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const name = clip(data.name, 60), text = String(data.text == null ? "" : data.text).trim().slice(0, 1500);
  const rating = Math.round(Number(data.rating));
  const email = clip(data.email, 120);
  if (!name) throw new Error("REVIEW_NAME");
  if (!(rating >= 1 && rating <= 5)) throw new Error("REVIEW_RATING");
  if (text.length < 10) throw new Error("REVIEW_SHORT");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("REVIEW_EMAIL");
  // at most 3 reviews an hour from the same browser
  const cache = CacheService.getScriptCache(), key = "rv_" + clip(data.vid, 40);
  if (data.vid) {
    const n = Number(cache.get(key) || 0);
    if (n >= 3) throw new Error("REVIEW_TOO_MANY");
    cache.put(key, String(n + 1), 3600);
  }
  const visit = REVIEW_VISITS.indexOf(data.visit) >= 0 ? data.visit : "Restaurant";
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const t = reviewTable_();
    const row = t.headers.map(h => ({ ID: "R" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(), Received: new Date(), Status: "New",
      Name: text_(name), Rating: rating, Visit: visit, Review: text_(text), Email: text_(email), Language: data.lang === "am" ? "Amharic" : "English", "Offers by email": data.offers === true && email ? "Yes" : "No",
      Reply: "", History: "" })[h]);
    t.sheet.appendRow(row);
  } finally {
    lock.releaseLock();
  }
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    MailApp.sendEmail({ to: NOTIFY_EMAIL || Session.getEffectiveUser().getEmail(), name: "Selam Village website",
      subject: "New review: " + "★".repeat(rating) + "☆".repeat(5 - rating) + " from " + name,
      body: name + " (" + visit + ", " + rating + "/5):\n\n" + text + "\n\nIt is not on the website yet. Publish or hide it in the admin page under Reviews.\n\nAll reviews: " +
        ss.getUrl() + "#gid=" + ss.getSheetByName(REVIEW_SHEET).getSheetId() });
  } catch (err) { console.error(err); }
  return { ok: true };
}

// For the website: published reviews, newest first, with the average
function publicReviews_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("public_reviews");
  if (hit) return JSON.parse(hit);
  const t = readTable_(REVIEW_SHEET);
  const list = [];
  if (t) t.rows.forEach((r, i) => { if (String(r[t.headers.indexOf("Status")]) === "Published") list.push(reviewObj_(t, i, false)); });
  list.reverse();
  const count = list.length;
  const stars = [1, 2, 3, 4, 5].map(n => list.filter(x => x.rating === n).length);
  const out = { ok: true, count: count, average: count ? Math.round(list.reduce((n, x) => n + x.rating, 0) / count * 10) / 10 : 0, stars: stars,
    reviews: list.slice(0, 60).map(x => { delete x.lang; return x; }) };
  cache.put("public_reviews", JSON.stringify(out), 300);
  return out;
}

function listReviews_() {
  const t = readTable_(REVIEW_SHEET);
  if (!t) return [];
  return t.rows.map((r, i) => reviewObj_(t, i, true)).reverse();
}

function setReview_(data, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const t = reviewTable_();
    const i = t.rows.findIndex(r => String(r[0]) === String(data.id));
    if (i < 0) throw new Error("NOT_FOUND");
    const values = {}, notes = [];
    if (data.status !== undefined) {
      if (REVIEW_STATUSES.indexOf(data.status) < 0) throw new Error("Bad status");
      values.Status = data.status; notes.push(data.status);
    }
    if (data.reply !== undefined) {
      values.Reply = String(data.reply).trim().slice(0, 1000);
      notes.push(values.Reply ? "Replied" : "Reply removed");
    }
    if (!notes.length) return;
    setCells_(t, i, values);
    appendHistory_(t, i, stamp_(who.name, notes.join(", ")));
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("public_reviews");
}
