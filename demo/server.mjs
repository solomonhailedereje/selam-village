// Local demo: serves the website and runs the real Apps Script backend (google-sheet/*.gs) in Node,
// with small stand-ins for Google's services. Nothing is sent to Google; emails are only logged.
// Start: node demo/server.mjs   →   http://127.0.0.1:8091   (admin: user "admin", password from DEMO_ADMIN_PASSWORD, default "selam-demo")
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "demo", "data");
const PORT = Number(process.env.PORT || 8091);
const BASE = `http://127.0.0.1:${PORT}`;
const TZ = "Africa/Addis_Ababa";
fs.mkdirSync(path.join(DATA, "drive"), { recursive: true });

/* ---------- saved state (sheets, script properties) ---------- */
const STATE_FILE = path.join(DATA, "state.json");
const revive = (k, v) => (v && typeof v === "object" && v.__date ? new Date(v.__date) : v);
const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8"), revive) : { sheets: {}, order: [], props: {}, drive: {} };
state.props.ADMIN_PASSWORD ||= process.env.DEMO_ADMIN_PASSWORD || "selam-demo";
let dirty = false;
const save = () => { dirty = true; };
setInterval(() => {
  if (!dirty) return; dirty = false;
  const json = JSON.stringify(state, function (k, v) { const raw = this[k]; return raw instanceof Date ? { __date: raw.toISOString() } : v; });
  fs.writeFileSync(STATE_FILE + ".tmp", json); fs.renameSync(STATE_FILE + ".tmp", STATE_FILE);
}, 500).unref();

/* ---------- helpers ---------- */
const warned = new Set();
const noop = (name) => { if (!warned.has(name)) { warned.add(name); console.log(`  (demo: ${name} does nothing)`); } };
// Unknown methods return the object itself, so chained formatting calls (setFontWeight, setBackground …) are harmless.
const chain = (obj, label) => new Proxy(obj, { get(t, k) { if (k in t || typeof k === "symbol") return t[k]; return (...a) => { noop(`${label}.${String(k)}`); return chain(t, label); }; } });
const toSigned = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const toBuf = (x) => (typeof x === "string" ? Buffer.from(x, "utf8") : Buffer.from(Array.from(x, (b) => b & 255)));

/* ---------- SpreadsheetApp ---------- */
// Like Google Sheets: a leading ' only marks the text as text and is not kept in the cell
const asEntered = (x) => (typeof x === "string" && x.startsWith("'") ? x.slice(1) : x);
function makeSheet(name) {
  const rows = () => state.sheets[name];
  const lastRow = () => { const r = rows(); for (let i = r.length - 1; i >= 0; i--) if (r[i].some((c) => c !== "" && c != null)) return i + 1; return 0; };
  const lastCol = () => rows().reduce((m, r) => { for (let j = r.length - 1; j >= 0; j--) if (r[j] !== "" && r[j] != null) return Math.max(m, j + 1); return m; }, 0);
  const cell = (r, c) => { const R = rows(); while (R.length < r) R.push([]); const row = R[r - 1]; while (row.length < c) row.push(""); return row; };
  const range = (r, c, nr = 1, nc = 1) => {
    if (typeof r === "string") { // A1 notation, e.g. "A1:C3" or "B2"
      const m = r.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i); const col = (s) => s.toUpperCase().split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
      const r1 = +m[2], c1 = col(m[1]); return range(r1, c1, m[3] ? +m[4] - r1 + 1 : 1, m[3] ? col(m[3]) - c1 + 1 : 1);
    }
    return chain({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = rows()[r - 1 + i]?.[c - 1 + j]; return v == null ? "" : v; })),
      getDisplayValues() { return this.getValues().map((x) => x.map(String)); },
      getValue() { return this.getValues()[0][0]; },
      setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { cell(r + i, c + j)[c - 1 + j] = asEntered(x); })); save(); return this; },
      setValue(x) { cell(r, c)[c - 1] = asEntered(x); save(); return this; },
      clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) cell(r + i, c + j)[c - 1 + j] = ""; save(); return this; },
      getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc,
    }, "Range");
  };
  return chain({
    getName: () => name, getSheetId: () => state.order.indexOf(name) + 1,
    getRange: range, getLastRow: lastRow, getLastColumn: lastCol, getMaxRows: () => Math.max(1000, rows().length), getMaxColumns: () => Math.max(26, lastCol()),
    getDataRange() { return range(1, 1, Math.max(1, lastRow()), Math.max(1, lastCol())); },
    appendRow(v) { const n = lastRow() + 1; cell(n, v.length); rows()[n - 1] = v.map(asEntered); save(); return this; },
    deleteRow(n) { rows().splice(n - 1, 1); save(); return this; },
    deleteRows(n, k) { rows().splice(n - 1, k); save(); return this; },
    insertRowBefore(n) { rows().splice(n - 1, 0, []); save(); return this; },
    clear() { state.sheets[name] = []; save(); return this; },
  }, `Sheet "${name}"`);
}
const spreadsheet = chain({
  getSheetByName: (n) => (state.sheets[n] ? makeSheet(n) : null),
  insertSheet(n) { if (!state.sheets[n]) { state.sheets[n] = []; state.order.push(n); save(); } return makeSheet(n); },
  getSheets: () => state.order.map(makeSheet),
  getUrl: () => `${BASE}/demo/sheets`, getId: () => "demo-spreadsheet", getName: () => "Selam Village bookings (demo)",
}, "Spreadsheet");
const SpreadsheetApp = chain({ getActiveSpreadsheet: () => spreadsheet, flush() {} }, "SpreadsheetApp");

/* ---------- Utilities ---------- */
function formatDate(d, tz, fmt) {
  d = d instanceof Date ? d : new Date(d);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz || TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  const mon = new Intl.DateTimeFormat("en-US", { timeZone: tz || TZ, month: "short" }).format(d);
  const offMin = Math.round((Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const off = offMin === 0 ? "Z" : `${offMin < 0 ? "-" : "+"}${String(Math.floor(Math.abs(offMin) / 60)).padStart(2, "0")}:${String(Math.abs(offMin) % 60).padStart(2, "0")}`;
  const dow = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  return fmt.replace(/'([^']*)'|yyyy|yy|MMM|MM|dd|HH|mm|ss|EEE|XXX|u/g, (t, lit) => lit !== undefined ? lit :
    ({ yyyy: p.year, yy: p.year.slice(2), MMM: mon, MM: p.month, dd: p.day, HH: p.hour, mm: p.minute, ss: p.second, EEE: p.weekday, XXX: off, u: String(dow) })[t]);
}
function makeBlob(data, type = "application/octet-stream", name = "file") {
  let buf = toBuf(data);
  return chain({ getBytes: () => toSigned(buf), getContentType: () => type, getName: () => name, getDataAsString: () => buf.toString("utf8"),
    setName(n) { name = n; return this; }, setContentType(t) { type = t; return this; }, _buf: () => buf }, "Blob");
}
const Utilities = chain({
  formatDate, getUuid: () => crypto.randomUUID(), sleep() {},
  base64Encode: (x) => toBuf(x).toString("base64"), base64Decode: (s) => toSigned(Buffer.from(String(s), "base64")),
  base64EncodeWebSafe: (x) => toBuf(x).toString("base64url"), base64DecodeWebSafe: (s) => toSigned(Buffer.from(String(s), "base64url")),
  newBlob: makeBlob,
  computeDigest: (alg, v) => toSigned(crypto.createHash(alg).update(toBuf(v)).digest()),
  computeHmacSha256Signature: (v, k) => toSigned(crypto.createHmac("sha256", toBuf(k)).update(toBuf(v)).digest()),
  DigestAlgorithm: { SHA_256: "sha256", SHA_1: "sha1", MD5: "md5", SHA_512: "sha512" },
  Charset: { UTF_8: "utf8", US_ASCII: "ascii" },
}, "Utilities");

/* ---------- Drive (files kept in demo/data/drive) ---------- */
const driveFile = (id) => { const f = state.drive[id]; if (!f || f.folder) throw new Error("No item with the given ID could be found"); return chain({
  getId: () => id, getName: () => f.name, getUrl: () => `${BASE}/drive/${id}`, setSharing() { return this; },
  getBlob: () => makeBlob(fs.readFileSync(path.join(DATA, "drive", id)), f.mime, f.name) }, "File"); };
const driveFolder = (id) => chain({ getId: () => id, getName: () => state.drive[id].name,
  createFile(blob) { const fid = crypto.randomUUID().replace(/-/g, ""); fs.writeFileSync(path.join(DATA, "drive", fid), blob._buf());
    state.drive[fid] = { name: blob.getName(), mime: blob.getContentType(), parent: id }; save(); return driveFile(fid); } }, "Folder");
const DriveApp = chain({
  createFolder(n) { const id = "f" + crypto.randomUUID().replace(/-/g, ""); state.drive[id] = { name: n, folder: true }; save(); return driveFolder(id); },
  getFolderById(id) { if (!state.drive[id]?.folder) throw new Error("No folder"); return driveFolder(id); },
  getFileById: driveFile,
  Access: { ANYONE_WITH_LINK: "ANYONE_WITH_LINK", PRIVATE: "PRIVATE" }, Permission: { VIEW: "VIEW", EDIT: "EDIT" },
}, "DriveApp");

/* ---------- the rest ---------- */
const cache = new Map();
const CacheService = { getScriptCache: () => ({
  get: (k) => { const e = cache.get(k); return e && e.until > Date.now() ? e.v : null; },
  put: (k, v, s = 600) => { cache.set(k, { v: String(v), until: Date.now() + Math.min(s, 21600) * 1000 }); },
  remove: (k) => { cache.delete(k); },
  getAll: (ks) => Object.fromEntries(ks.map((k) => [k, cache.get(k)?.until > Date.now() ? cache.get(k).v : null]).filter(([, v]) => v != null)),
  putAll: (o, s) => { for (const [k, v] of Object.entries(o)) cache.set(k, { v: String(v), until: Date.now() + (s || 600) * 1000 }); },
  removeAll: (ks) => ks.forEach((k) => cache.delete(k)) }) };
const scriptProps = {
  getProperty: (k) => (k in state.props ? state.props[k] : null), setProperty(k, v) { state.props[k] = String(v); save(); return this; },
  deleteProperty(k) { delete state.props[k]; save(); return this; }, getProperties: () => ({ ...state.props }),
  setProperties(o) { Object.assign(state.props, o); save(); return this; }, getKeys: () => Object.keys(state.props) };
const MAIL_LOG = path.join(DATA, "emails.log");
const MailApp = { sendEmail(...a) {
  const m = typeof a[0] === "object" ? a[0] : { to: a[0], subject: a[1], body: a[2], ...(a[3] || {}) };
  fs.appendFileSync(MAIL_LOG, `\n=== ${new Date().toISOString()}  To: ${m.to}\nSubject: ${m.subject}\n${m.body || (m.htmlBody || "").replace(/<[^>]+>/g, " ")}\n`);
  console.log(`  ✉ email (not sent, logged in demo/data/emails.log): "${m.subject}" → ${m.to}`); },
  getRemainingDailyQuota: () => 100 };
const sandbox = {
  SpreadsheetApp, Utilities, DriveApp, CacheService, MailApp, GmailApp: MailApp,
  PropertiesService: { getScriptProperties: () => scriptProps, getUserProperties: () => scriptProps, getDocumentProperties: () => scriptProps },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {}, hasLock: () => true }), getDocumentLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
  Session: { getScriptTimeZone: () => TZ, getEffectiveUser: () => ({ getEmail: () => "demo@selamvillage.local" }), getActiveUser: () => ({ getEmail: () => "demo@selamvillage.local" }) },
  ScriptApp: { getService: () => ({ getUrl: () => `${BASE}/exec` }) },
  ContentService: { MimeType: { JSON: "application/json", TEXT: "text/plain", JAVASCRIPT: "application/javascript" },
    createTextOutput: (s) => ({ _s: String(s ?? ""), _t: "text/plain", setMimeType(t) { this._t = t; return this; }, getContent() { return this._s; } }) },
  HtmlService: { createHtmlOutput: (s) => ({ _s: String(s ?? ""), _t: "text/html", setTitle() { return this; }, getContent() { return this._s; } }) },
  UrlFetchApp: { fetch() { throw new Error("Online payment (telebirr) is not available in the demo. Choose pay at the hotel / cash."); } },
  LanguageApp: { translate: (t) => t },
  Logger: { log: (...a) => console.log("  log:", ...a) },
  console, Date, Math, JSON, Number, String, Array, Object, RegExp, Error, Boolean, Map, Set, Promise, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, escape, unescape,
};
vm.createContext(sandbox);
const gs = fs.readdirSync(path.join(ROOT, "google-sheet")).filter((f) => f.endsWith(".gs")).sort((a, b) => (a === "Code.gs" ? -1 : b === "Code.gs" ? 1 : a.localeCompare(b)));
vm.runInContext(gs.map((f) => `// ---- ${f}\n` + fs.readFileSync(path.join(ROOT, "google-sheet", f), "utf8")).join("\n;\n"), sandbox, { filename: "google-sheet" });
console.log("Loaded backend:", gs.join(", "));

/* ---------- HTTP ---------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".json": "application/json", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".woff2": "font/woff2" };
const fixUrls = (s) => s.replace(/https:\/\/lh3\.googleusercontent\.com\/d\/([A-Za-z0-9_-]+)=w\d+/g, `${BASE}/drive/$1`);
function runGs(fn, e) {
  try { const out = sandbox[fn](e); return { type: out?._t || "application/json", body: fixUrls(out?._s ?? JSON.stringify(out ?? { ok: true })) }; }
  catch (err) { console.error("  backend error:", err.stack?.split("\n").slice(0, 3).join(" | ")); return { type: "application/json", body: JSON.stringify({ ok: false, error: String(err.message || err) }) }; }
}
http.createServer((req, res) => {
  const u = new URL(req.url, BASE);
  const send = (code, type, body) => { res.writeHead(code, { "Content-Type": type, "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" }); res.end(body); };
  if (u.pathname === "/exec") {
    const parameter = Object.fromEntries(u.searchParams);
    if (req.method === "POST") { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { const r = runGs("doPost", { parameter, postData: { contents: b, type: req.headers["content-type"] || "text/plain" } }); send(200, r.type, r.body); }); return; }
    const r = runGs("doGet", { parameter }); return send(200, r.type, r.body);
  }
  if (u.pathname === "/config.js") return send(200, TYPES[".js"], `window.SELAM_SHEET_URL = "${BASE}/exec"; window.SELAM_DEMO = true;\n`);
  if (u.pathname.startsWith("/drive/")) { const id = u.pathname.slice(7).replace(/[^A-Za-z0-9]/g, ""); const f = state.drive[id];
    return f && !f.folder ? send(200, f.mime || "application/octet-stream", fs.readFileSync(path.join(DATA, "drive", id))) : send(404, "text/plain", "not found"); }
  if (u.pathname === "/demo/sheets") return send(200, "text/html; charset=utf-8", "<meta charset=utf-8><title>Demo sheets</title><style>body{font:13px system-ui;margin:20px}table{border-collapse:collapse;margin-bottom:28px}td{border:1px solid #ccc;padding:3px 6px;max-width:260px;overflow:hidden;white-space:nowrap}tr:first-child{font-weight:600;background:#f3f3f3}</style>" +
    state.order.map((n) => `<h3>${n}</h3><table>${state.sheets[n].map((r) => `<tr>${r.map((c) => `<td>${String(c instanceof Date ? c.toISOString() : c).replace(/</g, "&lt;")}</td>`).join("")}</tr>`).join("")}</table>`).join("") || "No data yet.");
  let file = path.join(ROOT, decodeURIComponent(u.pathname === "/" ? "/index.html" : u.pathname));
  if (!file.startsWith(ROOT) || file.includes(`${path.sep}demo${path.sep}data`)) return send(403, "text/plain", "forbidden");
  fs.readFile(file, (err, buf) => (err ? send(404, "text/plain", "not found") : send(200, TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", buf)));
}).listen(PORT, "127.0.0.1", () => console.log(`\nSelam Village demo: ${BASE}\nAdmin page:        ${BASE}/admin.html   (user: admin, password: ${state.props.ADMIN_PASSWORD})\nDemo sheet data:   ${BASE}/demo/sheets\n`));
