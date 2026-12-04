/* Selam Village admin: the header and footer of every printed bill and receipt (cashiers, waiters, butcher cashier)
   and the admin's Settings card for the company details: logo, name, address, phone, TIN, VAT registration number. */
(function () {
  "use strict";
  const A = () => window.SelamAdmin;
  const $ = s => document.querySelector(s);
  const esc = s => A().esc(s), L = s => A().L(s);
  let company = null;
  // what the server last sent (bills, bulk sales, orders all carry it)
  const remember = c => { if (c) company = c; return company || { name: "Selam Village", am: "ሰላም ቪሌጅ", address: "", phone: "", tin: "", vatReg: "", email: "", footer: "" }; };
  // receipt style for an 80 mm printer (also fine as a PDF)
  const css = `body{font:13px/1.45 ui-monospace,Menlo,monospace;margin:14px;max-width:340px}
    .rh{text-align:center;border-bottom:1px dashed #000;padding-bottom:8px;margin-bottom:8px}.rh img{width:72px;height:72px;object-fit:contain}
    .rh h1{font-size:17px;margin:4px 0 0}.rh p{margin:1px 0;font-size:12px}.rh .tax{font-weight:bold}
    .doc{text-align:center;font-weight:bold;font-size:14px;margin:6px 0;letter-spacing:.04em}.meta{font-size:12px}.meta p{margin:1px 0;text-align:left}
    p{text-align:center;margin:4px 0}table{width:100%;border-collapse:collapse;margin:10px 0}td{padding:2px 0;vertical-align:top}td:last-child{text-align:right;white-space:nowrap}
    .s td{border-top:1px dashed #000;padding-top:6px}.t td{border-top:1px dashed #000;font-weight:bold;padding-top:6px;font-size:15px}
    .rf{border-top:1px dashed #000;margin-top:10px;padding-top:6px;font-size:11.5px;text-align:center}`;
  function head(c, docTitle, meta) {
    c = remember(c);
    const logo = new URL("images/logo.png", location.href).href;
    return `<div class="rh"><img src="${esc(logo)}" alt=""><h1>${esc(c.name)}</h1>${c.am ? `<p>${esc(c.am)}</p>` : ""}
      ${c.address ? `<p>${esc(c.address)}</p>` : ""}${c.phone ? `<p>Tel ${esc(c.phone)}${c.email ? ` · ${esc(c.email)}` : ""}</p>` : ""}
      ${c.tin ? `<p class="tax">TIN: ${esc(c.tin)}</p>` : ""}${c.vatReg ? `<p class="tax">VAT reg. no.: ${esc(c.vatReg)}</p>` : ""}</div>
      ${docTitle ? `<div class="doc">${esc(docTitle)}</div>` : ""}
      ${meta && meta.length ? `<div class="meta">${meta.filter(m => m && m[1]).map(m => `<p>${esc(m[0])}: ${esc(m[1])}</p>`).join("")}</div>` : ""}`;
  }
  function foot(c) {
    c = remember(c);
    return `<div class="rf">${c.footer ? `${esc(c.footer)}<br>` : ""}${esc(L("Thank you!"))} · ${esc(c.name)}</div>`;
  }
  // open a print window with the header: body = the lines of the bill
  function print(c, { title, doc, meta, body }) {
    const w = window.open("", "_blank", "width=400,height=700");
    if (!w) { A().toast(L("The browser blocked the print window. Allow pop-ups for this page."), true); return null; }
    const page = `${head(c, doc, meta)}${body}${foot(c)}`;
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title || doc || "Receipt")}</title><style>${css}</style>
      ${A().lang() === "am" && window.EthCal ? EthCal.html(page) : page}<script>window.onload=()=>{setTimeout(()=>print(),200)}<\/script>`);
    w.document.close();
    return w;
  }
  window.SelamReceipt = { print, head, foot, css, remember, company: () => remember() };

  /* ---- Settings (admin): the company details ---- */
  const form = $("#companyForm");
  if (!form) return;
  async function load() {
    try {
      const c = remember((await A().api("companyInfo")).company);
      ["name", "am", "address", "phone", "email", "tin", "vatReg", "footer"].forEach(k => { form.elements[k].value = c[k] || ""; });
      $("#companyWarn").hidden = !!(c.tin && c.vatReg);
    } catch (err) { $("#companyMsg").textContent = err.message; }
  }
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const d = {};
    ["name", "am", "address", "phone", "email", "tin", "vatReg", "footer"].forEach(k => { d[k] = form.elements[k].value; });
    try { remember((await A().api("saveCompany", d)).company); $("#companyWarn").hidden = !!(d.tin && d.vatReg); A().toast(L("Saved.")); }
    catch (err) { $("#companyMsg").textContent = err.message; }
  });
  $("#companyTest").addEventListener("click", () => print(null, { doc: L("Sample receipt"), meta: [[L("Date"), new Date().toLocaleString()]],
    body: `<table><tr><td>1 ×</td><td>Shiro</td><td>250</td></tr><tr class="s"><td></td><td>${esc(L("Subtotal"))}</td><td>250 ETB</td></tr><tr><td></td><td>${esc(L("VAT"))} 15%</td><td>37.5 ETB</td></tr><tr class="t"><td></td><td>${esc(L("Total"))}</td><td>287.5 ETB</td></tr></table>` }));
  addEventListener("admin:view", e => { if (e.detail === "settings" && A().isAdmin()) load(); });
})();
