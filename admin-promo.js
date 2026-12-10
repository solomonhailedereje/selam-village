/* Admin page: email customers. Only customers who agreed to receive offers are listed (the "Yes, email me offers"
   box on the website's forms, or on reception's reservation form), once each. The admin writes an offer (English, and Amharic if they like), ticks who
   receives it, sends themselves a test and then sends it. Each email has an "Unsubscribe" link; unsubscribed people
   are greyed out and never receive one. Google sends about 100 emails a day from a free account: the rest waits
   under "Sent before" with a "Send the rest" button. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  const FROM = ["Room", "Event / catering", "Meat supply", "Review"];
  let data = null, from = "all", picked = new Set(), busy = false;
  const form = $("#promoForm");
  const say = (t, ok) => { const m = $("#promoMsg"); m.textContent = t; m.classList.toggle("promo-msg-ok", !!ok); };
  const ERR = { PROMO_EMPTY: "Write a subject and a message first.", PROMO_NOBODY: "Tick at least one customer.", PROMO_NOT_FOUND: "That email was not found." };

  async function load() {
    try { data = await A().api("promoList"); } catch (e) { $("#promoList").innerHTML = `<p class="none">${esc(L(e.message || "Could not load."))}</p>`; return; }
    picked = new Set(data.contacts.filter(c => !c.off).map(c => c.email)); // everyone, until the admin unticks someone
    render();
  }
  const shown = () => data.contacts.filter(c => from === "all" || c.from.includes(from));
  const chosen = () => shown().filter(c => !c.off && picked.has(c.email));

  function render() {
    if (!data) return;
    const live = data.contacts.filter(c => !c.off);
    $("#promoTiles").innerHTML = [["Customers who agreed", live.length], ["Unsubscribed", data.contacts.length - live.length], ["Emails Google still sends today", data.quota]]
      .map(([k, v]) => `<div class="tile"><span>${esc(L(k))}</span><b>${esc(String(v))}</b></div>`).join("");
    const count = f => data.contacts.filter(c => !c.off && (f === "all" || c.from.includes(f))).length;
    $("#promoWho").innerHTML = [["all", "Everyone"]].concat(FROM.map(f => [f, f])).filter(([f]) => f === "all" || count(f))
      .map(([f, n]) => `<button type="button" data-from="${esc(f)}" class="${from === f ? "active" : ""}">${esc(L(n))}<span>${count(f)}</span></button>`).join("");
    const list = shown();
    $("#promoList").innerHTML = list.length ? `<table><thead><tr><th><input type="checkbox" id="promoAll" aria-label="${esc(L("Everyone"))}" ${list.every(c => c.off || picked.has(c.email)) ? "checked" : ""}></th>
      <th>${L("Customer")}</th><th class="hide-phone">${L("From")}</th><th class="hide-phone">${L("Last time")}</th><th class="hide-phone">${L("Language")}</th></tr></thead><tbody>` +
      list.map(c => `<tr class="${c.off ? "off" : ""}"><td><input type="checkbox" data-email="${esc(c.email)}" ${c.off ? "disabled" : picked.has(c.email) ? "checked" : ""}></td>
        <td translate="no"><b>${esc(c.name || "–")}</b><br><span class="sub small">${esc(c.email)}${c.off ? " · " + esc(L("unsubscribed")) : ""}</span></td>
        <td class="hide-phone">${c.from.map(f => esc(L(f))).join(", ")}${c.times > 1 ? ` <span class="sub small">×${c.times}</span>` : ""}</td>
        <td class="hide-phone">${esc(c.last || "–")}</td><td class="hide-phone">${c.lang === "am" ? "አማርኛ" : "English"}</td></tr>`).join("") + "</tbody></table>"
      : `<p class="none">${esc(L("No customer has agreed to receive offers yet. When a customer ticks \"Yes, email me Selam Village offers\" on the website, or reception ticks it on a reservation, they appear here."))}</p>`;
    const n = chosen().length;
    $("#promoSend").textContent = `📣 ${L("Send to")} ${n} ${L(n === 1 ? "customer" : "customers")}`;
    $("#promoSend").disabled = busy || !n;
    $("#promoPast").innerHTML = data.campaigns.length ? `<table><thead><tr><th>${L("Date")}</th><th>${L("Subject")}</th><th class="num">${L("Sent")}</th><th></th></tr></thead><tbody>` +
      data.campaigns.map(p => `<tr><td>${esc(p.created)}</td><td>${esc(p.subject)}<br><span class="sub small">${esc(L("by"))} ${esc(p.by)}</span></td>
        <td class="num">${p.sent} / ${p.to}</td><td>${p.sent < p.to ? `<button type="button" class="btn btn-small" data-rest="${esc(p.id)}" ${busy ? "disabled" : ""}>${L("Send the rest")} (${p.to - p.sent})</button>` : "✓"}</td></tr>`).join("") + "</tbody></table>"
      : `<p class="none">${esc(L("Nothing sent yet."))}</p>`;
  }

  const body = () => ({ subject: form.subject.value, message: form.message.value, subjectAm: form.subjectAm.value, messageAm: form.messageAm.value });
  const done = r => {
    let t = `✓ ${L("Sent to")} ${r.sent} ${L("of")} ${r.total}.`;
    if (r.left) t += ` ${r.left} ${L("are waiting: Google's daily limit is reached. Press \"Send the rest\" under \"Sent before\" tomorrow.")}`;
    if (r.failed) t += ` ${r.failed} ${L("could not be sent (wrong address?).")}`;
    return t;
  };
  async function run(fn) {
    if (busy) return; busy = true; render();
    try { await fn(); } catch (e) { say(L(ERR[e.message] || e.message || "Something went wrong."), false); }
    busy = false;
    await load();
  }

  $("#promoWho").addEventListener("click", e => { const b = e.target.closest("[data-from]"); if (!b) return; from = b.dataset.from; render(); });
  $("#promoList").addEventListener("change", e => {
    if (e.target.id === "promoAll") shown().forEach(c => { if (!c.off) e.target.checked ? picked.add(c.email) : picked.delete(c.email); });
    else if (e.target.dataset.email) e.target.checked ? picked.add(e.target.dataset.email) : picked.delete(e.target.dataset.email);
    render();
  });
  $("#promoTest").addEventListener("click", () => run(async () => {
    if (!form.subject.value.trim() || !form.message.value.trim()) throw new Error("PROMO_EMPTY");
    say(L("Sending…"), true);
    const r = await A().api("promoTest", body());
    say(`✓ ${L("Test sent to")} ${r.to}. ${L("Check how it looks, then send it to the customers.")}`, true);
  }));
  form.addEventListener("submit", e => {
    e.preventDefault();
    const list = chosen();
    if (!form.subject.value.trim() || !form.message.value.trim()) return say(L(ERR.PROMO_EMPTY));
    if (!list.length) return say(L(ERR.PROMO_NOBODY));
    if (!confirm(`${L("Send")} "${form.subject.value.trim()}" ${L("to")} ${list.length} ${L(list.length === 1 ? "customer" : "customers")}?`)) return;
    run(async () => {
      say(L("Sending… this can take a minute."), true);
      const r = await A().api("promoSend", Object.assign(body(), { emails: list.map(c => c.email) }));
      say(done(r), true);
      if (!r.left) form.reset();
    });
  });
  $("#promoPast").addEventListener("click", e => {
    const b = e.target.closest("[data-rest]"); if (!b) return;
    run(async () => { say(L("Sending…"), true); say(done(await A().api("promoSend", { id: b.dataset.rest })), true); });
  });
  $("#promoCopy").addEventListener("click", async () => {
    const list = chosen().map(c => c.email).join(", ");
    if (!list) return say(L(ERR.PROMO_NOBODY));
    try { await navigator.clipboard.writeText(list); say(`✓ ${chosen().length} ${L("emails copied.")}`, true); }
    catch (_) { prompt(L("Copy the emails:"), list); }
  });

  addEventListener("admin:view", e => { if (e.detail === "promo") load(); });
  addEventListener("admin:stop", () => { data = null; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(render, 0)));
})();
