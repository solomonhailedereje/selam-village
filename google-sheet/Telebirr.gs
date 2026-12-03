/**
 * Selam Village: telebirr online payment (telebirr "H5 C2B Web Checkout" merchant API)
 *
 * Add this as a second file in the Apps Script editor (+ → Script, name it "Telebirr"). Setup: google-sheet/SETUP.md.
 *
 * Flow: the guest books on rooms.html and chooses "Pay now with telebirr" → the reservation is saved as
 * "Awaiting payment" (the room is held for a short time) → we ask telebirr for a checkout page and send the guest there →
 * after paying, telebirr sends the guest back to booking.html and calls our notify URL → we ask telebirr directly
 * (queryOrder) whether the order is paid; only then is the booking confirmed and the QR code emailed.
 *
 * The owner enters the telebirr details on the admin page (Settings → Online payment with telebirr) and switches
 * payments on there. They are kept in the script properties (never in this file, which is public on GitHub):
 *   TELEBIRR_ENV               test | production
 *   TELEBIRR_FABRIC_APP_ID     "Fabric App ID" from Ethio Telecom
 *   TELEBIRR_APP_SECRET        "App Secret"
 *   TELEBIRR_MERCHANT_APP_ID   "Merchant App ID"
 *   TELEBIRR_MERCHANT_CODE     merchant short code
 *   TELEBIRR_PRIVATE_KEY       your RSA private key (PEM, the -----BEGIN PRIVATE KEY----- block)
 *   TELEBIRR_ENABLED           true → customers are offered telebirr (switched on and off on the admin page)
 *
 * A booking or order counts as paid only when telebirr itself says so (queryOrder), never before.
 *
 * Request format and endpoints follow the open-source telebirr-js client (MIT) and telebirr's H5 C2B quick guide
 * (developer.ethiotelecom.et). Check them against the guide Ethio Telecom gives you when the merchant account is opened.
 */
const TELEBIRR_URLS = {
  test: {
    api: "https://developerportal.ethiotelebirr.et:38443/apiaccess/payment/gateway",
    web: "https://developerportal.ethiotelebirr.et:38443/payment/web/paygate?",
  },
  production: {
    api: "https://superapp.ethiomobilemoney.et:38443/apiaccess/payment/gateway",
    web: "https://superapp.ethiomobilemoney.et:38443/payment/web/paygate?",
  },
};

function telebirrConfig_() {
  const p = PropertiesService.getScriptProperties();
  const cfg = {
    env: p.getProperty("TELEBIRR_ENV") === "production" ? "production" : "test",
    fabricAppId: p.getProperty("TELEBIRR_FABRIC_APP_ID") || "",
    appSecret: p.getProperty("TELEBIRR_APP_SECRET") || "",
    merchantAppId: p.getProperty("TELEBIRR_MERCHANT_APP_ID") || "",
    merchantCode: p.getProperty("TELEBIRR_MERCHANT_CODE") || "",
    privateKey: p.getProperty("TELEBIRR_PRIVATE_KEY") || "",
    enabled: p.getProperty("TELEBIRR_ENABLED") === "true",
  };
  cfg.ready = !!(cfg.fabricAppId && cfg.appSecret && cfg.merchantAppId && cfg.merchantCode && cfg.privateKey);
  cfg.live = cfg.ready && cfg.enabled;
  cfg.mode = cfg.live ? "live" : "off";
  return cfg;
}

function tbPost_(cfg, path, body, token) {
  const headers = { "X-APP-Key": cfg.fabricAppId };
  if (token) headers.Authorization = token;
  const res = UrlFetchApp.fetch(TELEBIRR_URLS[cfg.env].api + path, {
    method: "post", contentType: "application/json", headers: headers, payload: JSON.stringify(body),
    muteHttpExceptions: true,
    // telebirr's TEST gateway serves an incomplete certificate chain; production is always verified
    validateHttpsCertificates: cfg.env === "production",
  });
  const code = res.getResponseCode(), text = res.getContentText();
  if (code === 401) CacheService.getScriptCache().remove("tb-token");
  if (code < 200 || code >= 300) throw new Error("telebirr " + path + " HTTP " + code + ": " + text.slice(0, 300));
  const out = JSON.parse(text);
  if (out.code !== undefined && out.code !== "0" && out.code !== "00000" && out.code !== 0) {
    throw new Error("telebirr " + path + " error " + out.code + ": " + (out.msg || out.message || text.slice(0, 300)));
  }
  return out;
}

// Fabric token: needed for every call, cached for 50 minutes
function tbToken_(cfg) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("tb-token");
  if (hit) return hit;
  const out = tbPost_(cfg, "/payment/v1/token", { appSecret: cfg.appSecret }, null);
  if (!out.token) throw new Error("telebirr: no token in the answer");
  cache.put("tb-token", out.token, 3000);
  return out.token;
}

function tbNonce_() {
  const A = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let s = "";
  for (let i = 0; i < 32; i++) s += A.charAt(Math.floor(Math.random() * A.length));
  return s;
}

// Canonical "key=value&…" string: top-level and biz_content fields, sorted, without the signature fields
function tbCanonical_(req) {
  const skip = { sign: 1, sign_type: 1, header: 1, refund_info: 1, openType: 1, raw_request: 1, biz_content: 1 };
  const map = {};
  Object.keys(req).forEach(k => { if (!skip[k]) map[k] = req[k]; });
  if (req.biz_content && typeof req.biz_content === "object") Object.keys(req.biz_content).forEach(k => { if (!skip[k]) map[k] = req.biz_content[k]; });
  return Object.keys(map).sort().map(k => k + "=" + String(map[k])).join("&");
}

function tbSign_(cfg, req) {
  return rsaPssSign_(tbCanonical_(req), cfg.privateKey);
}

/** Creates the telebirr order and returns the checkout page URL to send the guest to. */
function tbCreateCheckout_(cfg, orderId, title, amount, notifyUrl, redirectUrl, timeoutMinutes) {
  const token = tbToken_(cfg);
  const req = {
    timestamp: String(Math.floor(Date.now() / 1000)), nonce_str: tbNonce_(), method: "payment.preorder", version: "1.0",
    biz_content: {
      notify_url: notifyUrl, appid: cfg.merchantAppId, merch_code: cfg.merchantCode, merch_order_id: orderId,
      trade_type: "Checkout", title: title, total_amount: String(amount), trans_currency: "ETB",
      timeout_express: (timeoutMinutes || 30) + "m",
      payee_type: "5000", payee_identifier: cfg.merchantCode, payee_identifier_type: "04",
      redirect_url: redirectUrl,
    },
  };
  req.sign = tbSign_(cfg, req);
  req.sign_type = "SHA256WithRSA";
  const out = tbPost_(cfg, "/payment/v1/merchant/preOrder", req, token);
  const prepayId = out.biz_content && out.biz_content.prepay_id;
  if (!prepayId) throw new Error("telebirr: no prepay_id in the answer");
  const map = { appid: cfg.merchantAppId, merch_code: cfg.merchantCode, nonce_str: tbNonce_(), prepay_id: prepayId, timestamp: String(Math.floor(Date.now() / 1000)) };
  const sign = rsaPssSign_(tbCanonical_(map), cfg.privateKey);
  return TELEBIRR_URLS[cfg.env].web + "appid=" + map.appid + "&merch_code=" + map.merch_code + "&nonce_str=" + map.nonce_str +
    "&prepay_id=" + map.prepay_id + "&timestamp=" + map.timestamp + "&sign=" + encodeURIComponent(sign) +
    "&sign_type=SHA256WithRSA&version=1.0&trade_type=Checkout";
}

/** Asks telebirr whether an order is paid. Returns { paid, failed, status, amount, transId }. */
function tbQueryOrder_(cfg, orderId) {
  const token = tbToken_(cfg);
  const req = {
    timestamp: String(Math.floor(Date.now() / 1000)), nonce_str: tbNonce_(), method: "payment.queryorder", version: "1.0",
    biz_content: { appid: cfg.merchantAppId, merch_code: cfg.merchantCode, merch_order_id: orderId },
  };
  req.sign = tbSign_(cfg, req);
  req.sign_type = "SHA256WithRSA";
  const biz = tbPost_(cfg, "/payment/v1/merchant/queryOrder", req, token).biz_content || {};
  const pick = keys => { for (let i = 0; i < keys.length; i++) if (biz[keys[i]] != null && biz[keys[i]] !== "") return String(biz[keys[i]]); return ""; };
  const status = pick(["trade_status", "tradeStatus", "order_status", "orderStatus"]).toUpperCase();
  return {
    paid: ["PAY_SUCCESS", "SUCCESS", "PAID", "COMPLETED"].indexOf(status) >= 0,
    failed: ["PAY_FAILED", "FAILED", "PAY_CANCEL", "CANCEL", "CANCELLED"].indexOf(status) >= 0,
    status: status, amount: pick(["total_amount", "totalAmount"]), transId: pick(["trans_id", "transId", "payment_order_id"]),
  };
}

/* ---------------------------------------------------------------------------
 * RSA-PSS signature (SHA-256, MGF1-SHA-256, 32-byte salt), as telebirr requires.
 * Apps Script only offers PKCS#1 v1.5 signatures, so this is done here with BigInt.
 * ------------------------------------------------------------------------- */
function rsaPssSign_(text, pem) {
  const key = rsaKey_(pem);
  const sha = bytes => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(b => b & 255);
  const toSigned = arr => arr.map(b => (b > 127 ? b - 256 : b));
  const hLen = 32, sLen = 32;
  const modBits = key.n.toString(2).length;
  const emLen = Math.ceil((modBits - 1) / 8);
  const mHash = sha(toSigned(utf8_(text)));
  const salt = [];
  for (let i = 0; i < sLen; i++) salt.push(Math.floor(Math.random() * 256));
  const H = sha(toSigned([0, 0, 0, 0, 0, 0, 0, 0].concat(mHash, salt)));
  const db = new Array(emLen - sLen - hLen - 2).fill(0).concat([1], salt);
  // MGF1 with SHA-256
  const mask = [];
  for (let c = 0; mask.length < db.length; c++) mask.push.apply(mask, sha(toSigned(H.concat([(c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255, c & 255]))));
  const masked = db.map((b, i) => b ^ mask[i]);
  masked[0] &= 255 >>> (8 * emLen - (modBits - 1));
  const em = masked.concat(H, [0xbc]);
  const s = modPow_(bytesToBig_(em), key.d, key.n);
  const k = Math.ceil(modBits / 8);
  const out = bigToBytes_(s, k);
  return Utilities.base64Encode(toSigned(out));
}

function utf8_(text) {
  return Utilities.newBlob(text).getBytes().map(b => b & 255);
}
function bytesToBig_(bytes) {
  let hex = "";
  bytes.forEach(b => { hex += (b < 16 ? "0" : "") + b.toString(16); });
  return BigInt("0x" + (hex || "0"));
}
function bigToBytes_(n, len) {
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const out = [];
  for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
  while (out.length < len) out.unshift(0);
  return out;
}
function modPow_(base, exp, mod) {
  let result = BigInt(1);
  base %= mod;
  while (exp > BigInt(0)) {
    if (exp & BigInt(1)) result = (result * base) % mod;
    base = (base * base) % mod;
    exp >>= BigInt(1);
  }
  return result;
}

// Reads n and d from a PEM private key (PKCS#8 "BEGIN PRIVATE KEY" or PKCS#1 "BEGIN RSA PRIVATE KEY")
function rsaKey_(pem) {
  const cache = rsaKey_.cache || (rsaKey_.cache = {});
  if (cache[pem]) return cache[pem];
  const b64 = String(pem).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  if (!b64) throw new Error("TELEBIRR_PRIVATE_KEY is empty");
  const der = Utilities.base64Decode(b64).map(b => b & 255);
  // One DER element at position p → { tag, start, end } of its value
  const el = p => {
    let len = der[p + 1], hdr = 2;
    if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = len * 256 + der[p + 2 + i]; hdr = 2 + n; }
    return { tag: der[p], start: p + hdr, end: p + hdr + len };
  };
  const outer = el(0);              // SEQUENCE
  let ver = el(outer.start);        // INTEGER version
  let next = el(ver.end);
  if (next.tag === 0x30) {          // PKCS#8: AlgorithmIdentifier, then an OCTET STRING holding the PKCS#1 key
    const oct = el(next.end);
    const inner = el(oct.start);
    ver = el(inner.start);
    next = el(ver.end);
  }
  const n = next, e = el(n.end), d = el(e.end);
  const big = x => bytesToBig_(der.slice(x.start, x.end));
  return (cache[pem] = { n: big(n), e: big(e), d: big(d) });
}

/* ---------- Admin page: Settings → Online payment with telebirr (owner only) ---------- */
function telebirrSettings_() {
  const c = telebirrConfig_();
  const p = PropertiesService.getScriptProperties();
  return {
    enabled: c.enabled && c.ready, ready: c.ready, env: c.env,
    fabricAppId: c.fabricAppId, merchantAppId: c.merchantAppId, merchantCode: c.merchantCode,
    hasSecret: !!c.appSecret, hasKey: !!c.privateKey,
    notifyUrl: ScriptApp.getService().getUrl() + "?action=telebirrNotify",
    lastTest: p.getProperty("TELEBIRR_LAST_TEST") || "",
  };
}

// Saves the details; the secret and the private key are only replaced when new ones are typed in
function saveTelebirr_(data) {
  const p = PropertiesService.getScriptProperties();
  const clip = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  p.setProperty("TELEBIRR_ENV", data.env === "production" ? "production" : "test");
  [["fabricAppId", "TELEBIRR_FABRIC_APP_ID"], ["merchantAppId", "TELEBIRR_MERCHANT_APP_ID"], ["merchantCode", "TELEBIRR_MERCHANT_CODE"]].forEach(([k, prop]) => {
    if (data[k] != null) p.setProperty(prop, clip(data[k], 200));
  });
  if (clip(data.appSecret, 500)) p.setProperty("TELEBIRR_APP_SECRET", clip(data.appSecret, 500));
  const key = clip(data.privateKey, 8000);
  if (key) {
    checkPrivateKey_(key);
    p.setProperty("TELEBIRR_PRIVATE_KEY", key);
  }
  CacheService.getScriptCache().remove("tb-token");
  p.deleteProperty("TELEBIRR_LAST_TEST");
  if (data.enabled === false) p.setProperty("TELEBIRR_ENABLED", "false");
  return telebirrSettings_();
}

// Asks telebirr for an access token: shows that the address, the App ID and the App Secret are right
function testTelebirr_() {
  const c = telebirrConfig_();
  if (!c.ready) throw new Error("Enter all the telebirr details first.");
  CacheService.getScriptCache().remove("tb-token");
  const when = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm");
  try {
    checkPrivateKey_(c.privateKey);
    tbToken_(c);
  } catch (err) {
    PropertiesService.getScriptProperties().setProperty("TELEBIRR_LAST_TEST", when + " failed: " + String(err.message || err).slice(0, 200));
    throw new Error("telebirr did not accept the connection: " + (err.message || err));
  }
  PropertiesService.getScriptProperties().setProperty("TELEBIRR_LAST_TEST", when + " ok");
  return telebirrSettings_();
}

// Switch online payment on or off. Switching on first checks the connection.
function setTelebirrOn_(on) {
  if (on) testTelebirr_();
  PropertiesService.getScriptProperties().setProperty("TELEBIRR_ENABLED", on ? "true" : "false");
  CacheService.getScriptCache().remove("menu");
  return telebirrSettings_();
}

// A usable RSA private key: PEM text that parses to a key of at least 1024 bits and can sign
function checkPrivateKey_(pem) {
  const bad = () => new Error("The private key could not be read. Paste the whole private key, including the -----BEGIN PRIVATE KEY----- (or BEGIN RSA PRIVATE KEY) and -----END … KEY----- lines.");
  if (!/-----BEGIN (RSA )?PRIVATE KEY-----[\s\S]+-----END (RSA )?PRIVATE KEY-----/.test(String(pem))) throw bad();
  let k;
  try { k = rsaKey_(pem); } catch (err) { throw bad(); }
  const bits = k && typeof k.n === "bigint" ? k.n.toString(2).length : 0;
  if (bits < 1024 || !k.e || !k.d || k.e < BigInt(3)) throw bad();
  // sign and verify a test text with the key itself (s^e mod n must give back the encoded message)
  try {
    const m = BigInt(123456789);
    if (modPow_(modPow_(m, k.d, k.n), k.e, k.n) !== m) throw bad();
  } catch (err) { throw bad(); }
}
