/* Selam Village: the Ethiopian calendar, for every page in Amharic (website, staff pages, printouts).
   EthCal.date("2026-12-04")       → "ኅዳር 25, 2019"
   EthCal.month("2026-12")         → "ኅዳር 22 – ታኅሣሥ 22, 2019 ዓ.ም." (a Gregorian month, as Ethiopian dates)
   EthCal.text(s)                  → every 2026-12-04 (and 04/12/2026, and 2026-12) in s written the Ethiopian way
   EthCal.auto(() => lang)         → while lang is "am", dates shown on the page are written the Ethiopian way,
                                     and date fields get an Ethiopian day / month / year picker. */
(function () {
  "use strict";
  const MONTHS = ["መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት", "መጋቢት", "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜ"];
  const DAYS = ["እሑድ", "ሰኞ", "ማክሰኞ", "ረቡዕ", "ሐሙስ", "ዓርብ", "ቅዳሜ"];
  const EPOCH = 1723856, fl = Math.floor;
  const ethToJdn = (y, m, d) => EPOCH + 365 + 365 * (y - 1) + fl(y / 4) + 30 * m + d - 31;
  const jdnToEth = j => {
    const r = (j - EPOCH) % 1461, n = (r % 365) + 365 * fl(r / 1460);
    return { y: 4 * fl((j - EPOCH) / 1461) + fl(r / 365) - fl(r / 1460), m: fl(n / 30) + 1, d: (n % 30) + 1 };
  };
  const gregToJdn = (y, m, d) => {
    const a = fl((14 - m) / 12), y2 = y + 4800 - a, m2 = m + 12 * a - 3;
    return d + fl((153 * m2 + 2) / 5) + 365 * y2 + fl(y2 / 4) - fl(y2 / 100) + fl(y2 / 400) - 32045;
  };
  const jdnToGreg = j => {
    const a = j + 32044, b = fl((4 * a + 3) / 146097), c = a - fl(146097 * b / 4);
    const d = fl((4 * c + 3) / 1461), e = c - fl(1461 * d / 4), m = fl((5 * e + 2) / 153);
    return { y: 100 * b + d - 4800 + fl(m / 10), m: m + 3 - 12 * fl(m / 10), d: e - fl((153 * m + 2) / 5) + 1 };
  };
  const pad = n => String(n).padStart(2, "0");
  const fromIso = iso => { const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number); return jdnToEth(gregToJdn(y, m, d)); };
  const toIso = (y, m, d) => { const g = jdnToGreg(ethToJdn(y, m, d)); return `${g.y}-${pad(g.m)}-${pad(g.d)}`; };
  const pagume = y => (y % 4 === 3 ? 6 : 5);
  const okDate = (y, m, d) => y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
  const date = iso => { const e = fromIso(iso); return `${MONTHS[e.m - 1]} ${e.d}, ${e.y}`; };
  const weekday = iso => DAYS[new Date(String(iso).slice(0, 10) + "T12:00:00Z").getUTCDay()];
  const lastDay = ym => { const [y, m] = ym.split("-").map(Number); return `${ym}-${pad(new Date(y, m, 0).getDate())}`; };
  // a Gregorian month (how the reports are grouped), written as the Ethiopian dates it covers
  function month(ym) {
    const a = fromIso(ym + "-01"), b = fromIso(lastDay(ym));
    return a.y === b.y ? `${MONTHS[a.m - 1]} ${a.d} – ${MONTHS[b.m - 1]} ${b.d}, ${b.y} ዓ.ም.` : `${MONTHS[a.m - 1]} ${a.d}, ${a.y} – ${MONTHS[b.m - 1]} ${b.d}, ${b.y} ዓ.ም.`;
  }
  // a date in the middle of a month, for "month and year" (reviews): the Ethiopian month of that day
  const monthOfDay = iso => { const e = fromIso(iso); return `${MONTHS[e.m - 1]} ${e.y} ዓ.ም.`; };
  // rewrite every date in a piece of text
  function text(s) {
    return String(s)
      .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y, m, d) => (okDate(+y, +m, +d) ? date(`${y}-${m}-${d}`) : all))
      .replace(/\b(\d{2})\/(\d{2})\/(\d{4})\b/g, (all, d, m, y) => (okDate(+y, +m, +d) ? date(`${y}-${m}-${d}`) : all))
      .replace(/(^|[^\d-])(\d{4})-(\d{2})(?![\d-])/g, (all, pre, y, m) => (+y >= 1990 && +y <= 2200 && +m >= 1 && +m <= 12 ? pre + month(`${y}-${m}`) : all));
  }
  const HAS = /\b\d{4}-\d{2}(-\d{2})?\b|\b\d{2}\/\d{2}\/\d{4}\b/;

  /* ---- on the page: text nodes are rewritten while the page is in Amharic; switching back restores them ---- */
  const original = new WeakMap(), done = new WeakMap();
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, OPTION: 1, CODE: 1 };
  let isAm = () => false, observer = null, busy = false;
  function fixNode(n) {
    const p = n.parentElement;
    if (!p || SKIP[p.tagName] || p.closest("[data-no-eth],[contenteditable]")) return;
    const v = n.nodeValue;
    if (done.get(n) === v || !HAS.test(v)) return;
    const out = text(v);
    if (out === v) return;
    original.set(n, v); done.set(n, out);
    n.nodeValue = out;
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { fixNode(root); return; }
    if (root.nodeType !== 1 || SKIP[root.tagName]) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n; const list = [];
    while ((n = w.nextNode())) list.push(n);
    list.forEach(fixNode);
    if (root.querySelectorAll) root.querySelectorAll('input[type="date"]').forEach(picker);
    if (root.tagName === "INPUT" && root.type === "date") picker(root);
  }
  function restore(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) if (done.get(n) === n.nodeValue && original.has(n)) { n.nodeValue = original.get(n); done.delete(n); }
  }

  /* ---- date fields: an Ethiopian day / month / year picker in Amharic; the real field keeps the Gregorian date ---- */
  const pickers = new Set();
  function picker(input) {
    if (input._eth || input.closest("[data-no-eth]") || input.dataset.ethDone === "script") return;
    const today = fromIso(new Date().toISOString().slice(0, 10));
    const wrap = document.createElement("span");
    wrap.className = "et-date";
    const mk = (label, opts) => {
      const s = document.createElement("select");
      s.setAttribute("aria-label", label);
      s.innerHTML = `<option value="">${label}</option>` + opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
      wrap.appendChild(s);
      return s;
    };
    const day = mk("ቀን", Array.from({ length: 30 }, (_, i) => [i + 1, i + 1]));
    const mon = mk("ወር", MONTHS.map((n, i) => [i + 1, n]));
    const year = mk("ዓ.ም.", Array.from({ length: 13 }, (_, i) => today.y - 10 + i).map(y => [y, y]));
    input.after(wrap);
    const fromInput = () => {
      if (!input.value) { day.value = mon.value = year.value = ""; return; }
      const e = fromIso(input.value);
      if (![...year.options].some(o => +o.value === e.y)) year.add(new Option(e.y, e.y));
      day.value = e.d; mon.value = e.m; year.value = e.y;
    };
    const toInput = () => {
      const y = +year.value, m = +mon.value;
      let d = +day.value;
      if (!(y && m && d)) return;
      if (m === 13 && d > pagume(y)) { d = pagume(y); day.value = d; }
      input.value = toIso(y, m, d);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    [day, mon, year].forEach(s => s.addEventListener("change", toInput));
    input.addEventListener("change", fromInput);
    input.addEventListener("input", fromInput);
    input._eth = { wrap, fromInput, last: null };
    pickers.add(input);
    show(input);
  }
  function show(input) {
    const am = isAm(), p = input._eth;
    p.wrap.hidden = !am;
    input.classList.toggle("eth-hidden", am);
    if (am) p.fromInput();
  }
  // the page may set a field's value from a script (a form opened for editing): keep the picker in step
  setInterval(() => {
    if (!isAm()) return;
    pickers.forEach(i => {
      if (!i.isConnected) { pickers.delete(i); return; }
      if (i._eth.last !== i.value && !i._eth.wrap.contains(document.activeElement)) { i._eth.last = i.value; i._eth.fromInput(); }
    });
  }, 400);

  function refresh() {
    if (!document.body) return;
    if (isAm()) walk(document.body); else restore(document.body);
    pickers.forEach(show);
  }
  function auto(getLang) {
    isAm = () => getLang() === "am";
    const start = () => {
      refresh();
      if (observer) return;
      observer = new MutationObserver(list => {
        if (busy || !isAm()) return;
        busy = true;
        try { list.forEach(m => { if (m.type === "characterData") fixNode(m.target); else m.addedNodes.forEach(walk); }); }
        finally { busy = false; }
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }
  // printouts (a new window): rewrite the dates of the HTML text, not of its tags
  const html = s => String(s).replace(/>([^<]+)</g, (all, t) => ">" + text(t) + "<");

  window.EthCal = { date, month, monthOfDay, weekday, text, html, fromIso, toIso, MONTHS, DAYS, auto, refresh };
})();
