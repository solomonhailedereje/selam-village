/**
 * Selam Village: promotional emails to customers (admin only).
 *
 * Only customers who said yes are listed: every website form that asks for an email has an unticked box
 * "Yes, email me Selam Village offers and news" (column "Offers by email"), and reception ticks the same box on a
 * reservation only when the guest agrees. The customer's most recent answer counts: a later "no" takes them off.
 * The list is read from the room bookings, event / catering and meat supply requests and reviews each time,
 * newest first, one line per email address. A customer who presses "Unsubscribe" in an email is kept in the "Email opt-outs" sheet
 * and never receives a promotional email again.
 *
 * Every email goes to one customer at a time (nobody sees the other addresses), in English or Amharic (the language
 * they used on the website), with an unsubscribe link. Google lets a free account send about 100 emails a day;
 * what is left over is kept in the "Promotional emails" sheet and sent with "Send the rest" on another day.
 */
const PROMO_SHEET = "Promotional emails";
const PROMO_HEADERS = ["ID", "Created", "By", "Subject", "Message", "Subject (Amharic)", "Message (Amharic)", "To", "Sent to", "Status"];
const OPTOUT_SHEET = "Email opt-outs";
const OPTOUT_HEADERS = ["Email", "Time"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Where customers' emails are found: sheet, the email column, the name column
const PROMO_SOURCES = [
  { sheet: SHEET_NAMES.Rooms, email: "Email", name: "Full name", what: "Room" },
  { sheet: SHEET_NAMES.Catering, email: "Email", name: "Name", what: "Event / catering" },
  { sheet: SHEET_NAMES.Meat, email: "Email", name: "Name", what: "Meat supply" },
  { sheet: "Reviews", email: "Email", name: "Name", what: "Review" },
];

function promoKey_() {
  const p = PropertiesService.getScriptProperties();
  let k = p.getProperty("PROMO_KEY");
  if (!k) { k = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""); p.setProperty("PROMO_KEY", k); }
  return k;
}
function promoSig_(email) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(email).toLowerCase(), promoKey_())).slice(0, 22);
}
function optOuts_() {
  const t = readTable_(OPTOUT_SHEET);
  const set = {};
  if (t) t.rows.forEach(r => { const e = String(r[0] || "").trim().toLowerCase(); if (e) set[e] = true; });
  return set;
}

// Every customer email, newest first
function promoContacts_() {
  const tz = Session.getScriptTimeZone();
  const out = {}, off = optOuts_();
  PROMO_SOURCES.forEach(src => {
    const t = readTable_(src.sheet);
    if (!t) return;
    const ei = t.headers.indexOf(src.email), ni = t.headers.indexOf(src.name);
    const li = t.headers.indexOf("Language"), di = Math.max(t.headers.indexOf("Received"), t.headers.indexOf("Created"));
    const oi = t.headers.indexOf("Offers by email");
    if (ei < 0) return;
    t.rows.forEach(r => {
      const email = String(r[ei] || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return;
      const when = di >= 0 && r[di] instanceof Date ? r[di] : null;
      const c = out[email] || (out[email] = { email: email, name: "", lang: "en", last: null, times: 0, from: [], yes: false, yesAt: null });
      const yes = oi >= 0 && /^(yes|true|✓)$/i.test(String(r[oi] || "").trim());
      if (!c.yesAt || (when && when >= c.yesAt)) { c.yes = yes; if (when) c.yesAt = when; } // the most recent answer counts
      c.times++;
      if (c.from.indexOf(src.what) < 0) c.from.push(src.what);
      if (!c.last || (when && when > c.last)) {
        if (when) c.last = when;
        if (ni >= 0 && String(r[ni] || "").trim()) c.name = String(r[ni]).trim();
        if (li >= 0 && r[li]) c.lang = /amharic|^am$/i.test(String(r[li])) ? "am" : "en";
      }
    });
  });
  return Object.keys(out).map(e => out[e]).filter(c => c.yes).map(c => ({
    email: c.email, name: c.name, lang: c.lang, times: c.times, from: c.from, off: !!off[c.email],
    last: c.last ? Utilities.formatDate(c.last, tz, "yyyy-MM-dd") : "",
  })).sort((a, b) => (b.last || "").localeCompare(a.last || ""));
}

function promoList_() {
  const t = readTable_(PROMO_SHEET);
  const tz = Session.getScriptTimeZone();
  const sent = t ? t.rows.map(r => {
    const o = {}; t.headers.forEach((h, i) => { o[h] = r[i]; });
    const to = String(o.To || "").split(",").filter(Boolean), done = String(o["Sent to"] || "").split(",").filter(Boolean);
    return { id: o.ID, created: o.Created instanceof Date ? Utilities.formatDate(o.Created, tz, "yyyy-MM-dd HH:mm") : String(o.Created || ""),
      by: o.By, subject: o.Subject, to: to.length, sent: done.length, status: o.Status };
  }).reverse() : [];
  return { contacts: promoContacts_(), campaigns: sent, quota: MailApp.getRemainingDailyQuota() };
}

function promoHtml_(c, subject, message, am) {
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const url = ScriptApp.getService().getUrl() + "?action=unsubscribe&e=" + encodeURIComponent(c.email) + "&k=" + promoSig_(c.email);
  const hello = c.name ? (am ? "ጤና ይስጥልኝ " + c.name + "፣" : "Dear " + c.name + ",") : (am ? "ጤና ይስጥልኝ፣" : "Hello,");
  const paras = String(message).split(/\n{2,}/).map(p => "<p>" + esc(p).replace(/\n/g, "<br>") + "</p>").join("");
  const off = am ? "ከዚህ በኋላ እንደዚህ ዓይነት ኢሜይል እንዳይደርስዎ ከፈለጉ፤ " : "Don't want these emails? ";
  const offLink = am ? "ከደብዳቤ ዝርዝሩ ይውጡ" : "Unsubscribe";
  const html = '<div style="font-family:Arial,\'Noto Sans Ethiopic\',sans-serif;max-width:560px;margin:0 auto;color:#1b1b1b">' +
    '<div style="background:#8a0303;color:#fff;padding:20px 24px;font-size:20px;font-weight:bold">' + (am ? "ሰላም ቪሌጅ" : "Selam Village") + "</div>" +
    '<div style="padding:24px;border:1px solid #e5e5e5;border-top:0"><p>' + esc(hello) + "</p>" + paras +
    '<p><a href="https://selamvillage.com" style="display:inline-block;background:#8a0303;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">' +
    (am ? "ድረ ገጻችንን ይጎብኙ" : "Visit selamvillage.com") + "</a></p>" +
    "<p>" + esc(am ? "ለማንኛውም ጥያቄ ይደውሉልን፤ " : "Questions? Call us on ") + esc(BUSINESS_PHONE) + "</p></div>" +
    '<p style="font-size:12px;color:#888;text-align:center;padding:12px">' + esc(off) + '<a href="' + url + '" style="color:#888">' + offLink + "</a></p></div>";
  const text = [hello, "", message, "", "https://selamvillage.com", (am ? "ለማንኛውም ጥያቄ ይደውሉልን፤ " : "Questions? Call us on ") + BUSINESS_PHONE, "", off + url].join("\n");
  return { html: html, text: text, unsub: url };
}

function promoSendOne_(c, camp) {
  const am = c.lang === "am" && String(camp.subjectAm || "").trim() && String(camp.messageAm || "").trim();
  const subject = am ? camp.subjectAm : camp.subject, message = am ? camp.messageAm : camp.message;
  const m = promoHtml_(c, subject, message, am);
  MailApp.sendEmail({ to: c.email, subject: subject, body: m.text, htmlBody: m.html, name: am ? "ሰላም ቪሌጅ" : "Selam Village",
    replyTo: NOTIFY_EMAIL || Session.getEffectiveUser().getEmail() });
}

function promoCheck_(data) {
  const clip = (v, n) => String(v || "").trim().slice(0, n);
  const camp = { subject: clip(data.subject, 150), message: clip(data.message, 5000), subjectAm: clip(data.subjectAm, 150), messageAm: clip(data.messageAm, 5000) };
  if (!camp.subject || !camp.message) throw new Error("PROMO_EMPTY");
  return camp;
}

// "Send me a test first": the email as customers will see it, to the business inbox
function promoTest_(data, who) {
  const camp = promoCheck_(data);
  const to = NOTIFY_EMAIL || Session.getEffectiveUser().getEmail();
  promoSendOne_({ email: to, name: who.name || "", lang: data.lang === "am" ? "am" : "en" }, camp);
  return { to: to, quota: MailApp.getRemainingDailyQuota() };
}

// Send to the chosen customers (or continue one that was cut short by Google's daily limit: data.id)
function promoSend_(data, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sheet_(PROMO_SHEET, PROMO_HEADERS);
    const contacts = {}; promoContacts_().forEach(c => { contacts[c.email] = c; });
    let row, camp, to, done;
    if (data.id) {
      const t = readTable_(PROMO_SHEET);
      const i = t.rows.findIndex(r => String(r[0]) === String(data.id));
      if (i < 0) throw new Error("PROMO_NOT_FOUND");
      const o = {}; t.headers.forEach((h, j) => { o[h] = t.rows[i][j]; });
      row = i + 2;
      camp = { subject: o.Subject, message: o.Message, subjectAm: o["Subject (Amharic)"], messageAm: o["Message (Amharic)"] };
      to = String(o.To || "").split(",").filter(Boolean); done = String(o["Sent to"] || "").split(",").filter(Boolean);
    } else {
      camp = promoCheck_(data);
      to = (Array.isArray(data.emails) ? data.emails : []).map(e => String(e).trim().toLowerCase()).filter(e => contacts[e] && !contacts[e].off);
      to = to.filter((e, i) => to.indexOf(e) === i);
      if (!to.length) throw new Error("PROMO_NOBODY");
      done = [];
      const id = "P" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase();
      sheet.appendRow([id, new Date(), who.name || who.user, text_(camp.subject), text_(camp.message), text_(camp.subjectAm), text_(camp.messageAm), to.join(","), "", "Sending"]);
      row = sheet.getLastRow();
      data.id = id;
    }
    const failed = [];
    for (const e of to) {
      if (done.indexOf(e) >= 0) continue;
      const c = contacts[e];
      if (!c || c.off) { done.push(e); continue; } // unsubscribed in the meantime: skipped
      if (MailApp.getRemainingDailyQuota() < 2) break; // keep one email for the booking notifications
      try { promoSendOne_(c, camp); done.push(e); } catch (err) { failed.push(e); console.error(err); }
    }
    const left = to.filter(e => done.indexOf(e) < 0).length;
    sheet.getRange(row, PROMO_HEADERS.indexOf("Sent to") + 1, 1, 2).setValues([[done.join(","), left ? "Waiting: daily limit" : "Sent"]]);
    return { id: data.id, sent: done.length, total: to.length, left: left, failed: failed.length, quota: MailApp.getRemainingDailyQuota() };
  } finally {
    lock.releaseLock();
  }
}

// The link in every email: the customer is taken off the list (a signed link, so nobody can remove someone else)
function promoUnsubscribe_(p) {
  const email = String(p.e || "").trim().toLowerCase();
  const ok = EMAIL_RE.test(email) && String(p.k || "") === promoSig_(email);
  if (ok && !optOuts_()[email]) sheet_(OPTOUT_SHEET, OPTOUT_HEADERS).appendRow([email, new Date()]);
  const msg = ok ? "You will not receive promotional emails from Selam Village any more.<br>ከዚህ በኋላ ከሰላም ቪሌጅ የማስታወቂያ ኢሜይል አይደርስዎትም።"
    : "This link is not valid. Please write to info@selamvillage.com.<br>ይህ ሊንክ ትክክል አይደለም። እባክዎ ወደ info@selamvillage.com ይጻፉልን።";
  return HtmlService.createHtmlOutput('<div style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;text-align:center;color:#1b1b1b">' +
    '<h2 style="color:#8a0303">Selam Village · ሰላም ቪሌጅ</h2><p>' + msg + '</p><p><a href="https://selamvillage.com" target="_top">selamvillage.com</a></p></div>')
    .setTitle("Selam Village");
}
