/* Admin page in Amharic. The page is written in English; when Amharic is chosen, every label, button and
   message that is in the dictionary below (admin-am.js) is shown in Amharic, including the ones drawn later.
   What guests and customers typed (names, notes, addresses) is never changed here: use the
   "Translate" buttons for that. The choice is kept on this device. */
(() => {
  const KEY = "selam-admin-lang";
  let lang = "en";
  try { lang = localStorage.getItem(KEY) === "am" ? "am" : "en"; } catch (_) {}
  const DICT = () => window.SELAM_ADMIN_AM || {};
  const RULES = () => window.SELAM_ADMIN_AM_RULES || [];
  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
  const ATTRS = ["placeholder", "title", "aria-label"];
  const orig = new WeakMap(); // text node → its English text

  // English → Amharic for one string (exact entry first, then the patterns), or null
  function toAm(text) {
    const t = text.trim();
    if (!t || /[ሀ-፿]/.test(t) && !/[A-Za-z]{3}/.test(t)) return null;
    const d = DICT();
    if (Object.prototype.hasOwnProperty.call(d, t)) return text.replace(t, d[t]);
    for (const [re, fn] of RULES()) {
      const m = t.match(re);
      if (m) {
        const out = typeof fn === "function" ? fn(m, L) : fn;
        if (out != null) return text.replace(t, out);
      }
    }
    return null;
  }
  // For scripts: L("English") gives the text in the chosen language
  function L(text) {
    if (lang !== "am" || text == null) return text;
    return toAm(String(text)) ?? text;
  }

  const skipped = el => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (SKIP.has(e.tagName) || e.hasAttribute("data-am") || e.getAttribute("translate") === "no" || e.hasAttribute("data-tr") || e.classList.contains("translated")) return true;
    }
    return false;
  };

  function doText(node) {
    const p = node.parentElement;
    if (!p || skipped(p)) return;
    // a select option without a value sends its text: keep the English value before changing the text
    if (p.tagName === "OPTION" && !p.hasAttribute("value")) p.setAttribute("value", orig.get(node) ?? node.nodeValue);
    const cur = node.nodeValue;
    let en = orig.get(node);
    if (en == null || (cur !== en && cur !== node.__am)) { en = cur; orig.set(node, en); } // the script wrote new English text
    const want = lang === "am" ? (toAm(en) ?? en) : en;
    node.__am = lang === "am" ? want : undefined;
    if (cur !== want) node.nodeValue = want;
  }
  function doAttrs(el) {
    if (skipped(el)) return;
    ATTRS.forEach(a => {
      if (!el.hasAttribute(a)) return;
      const k = "__en_" + a;
      const cur = el.getAttribute(a);
      if (el[k] == null || (cur !== el[k] && cur !== el["__am_" + a])) el[k] = cur;
      const want = lang === "am" ? (toAm(el[k]) ?? el[k]) : el[k];
      el["__am_" + a] = want;
      if (cur !== want) el.setAttribute(a, want);
    });
  }
  // Paragraphs with bold words etc. carry their whole Amharic version in data-am
  function doBlock(el) {
    if (el.__en == null) el.__en = el.innerHTML;
    const want = lang === "am" ? el.getAttribute("data-am") : el.__en;
    if (el.innerHTML !== want) el.innerHTML = want;
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 1 || root.nodeType === 9 || root.nodeType === 11) {
      if (root.nodeType === 1 && root.hasAttribute("data-am")) doBlock(root);
      root.querySelectorAll && root.querySelectorAll("[data-am]").forEach(doBlock);
    }
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) doAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = tw.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }

  let busy = false;
  const mo = new MutationObserver(list => {
    if (busy) return;
    busy = true;
    try {
      list.forEach(m => {
        if (m.type === "characterData") doText(m.target);
        else if (m.type === "attributes") doAttrs(m.target);
        else m.addedNodes.forEach(walk);
      });
    } finally { mo.takeRecords(); busy = false; }
  });

  function setLang(next) {
    lang = next === "am" ? "am" : "en";
    try { localStorage.setItem(KEY, lang); } catch (_) {}
    document.documentElement.lang = lang;
    busy = true;
    try { walk(document.body); } finally { mo.takeRecords(); busy = false; }
  }

  function start() {
    document.documentElement.lang = lang;
    if (lang === "am") walk(document.body);
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);

  window.AdminI18n = { lang: () => lang, setLang, L };
})();
