/* order.html: the customer's food order, live. Shows each kitchen step (received → cooking → ready)
   and refreshes by itself. After a telebirr payment the customer lands here. */
(() => {
  const URL_ = window.SELAM_SHEET_URL || "";
  const box = document.getElementById("booking");
  const params = new URLSearchParams(location.search);
  const code = (params.get("code") || "").toUpperCase();
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const both = (en, am) => `<span class="lang-en">${en}</span><span class="lang-am">${am}</span>`;
  const money = v => Number(v || 0).toLocaleString("en-US");
  const etb = v => both(`ETB ${money(v)}`, `${money(v)} ብር`);
  const PHONE = "+251 95 831 2525";
  let timer, polls = 0;

  const STEPS = [
    ["New", "Received", "ደርሷል"],
    ["Preparing", "Cooking", "እየተዘጋጀ"],
    ["Ready", "Ready", "ዝግጁ"],
    ["Completed", "Done", "ተጠናቋል"],
  ];

  function render(o) {
    if (!o.ok) {
      box.innerHTML = `<span class="state bad">${both("Order not found", "ትዕዛዙ አልተገኘም")}</span>
        <p>${both(`Please call us on ${PHONE}.`, `እባክዎ በ${PHONE} ይደውሉልን።`)}</p>`;
      return;
    }
    const delivery = o.type === "Delivery", dine = o.type === "Dine-in";
    const typeText = delivery ? both("Delivery", "ማድረስ") : dine ? both(`Dine-in, table ${esc(o.table)}`, `እዚሁ፣ ጠረጴዛ ${esc(o.table)}`) : both("Pickup", "መጥተው ይወስዳሉ");
    const lines = (o.items || []).map(l => `<li><span>${esc(l.qty)} × ${both(esc(l.en || l.am), esc(l.am || l.en))}</span><b>${etb(l.sum)}</b></li>`).join("");
    const bill = `<ul class="order-lines">${lines}
      ${+o.fee ? `<li><span>${both("Delivery", "የማድረሻ ክፍያ")}</span><b>${etb(o.fee)}</b></li>` : ""}
      <li class="total"><span>${both("Total", "ጠቅላላ")}</span><b>${etb(o.total)}</b></li></ul>
      <dl><dt>${both("Order number", "የትዕዛዝ ቁጥር")}</dt><dd>${esc(o.code)}</dd><dt>${both("Order", "ዓይነት")}</dt><dd>${typeText}</dd>
      <dt>${both("Payment", "ክፍያ")}</dt><dd>${o.payment === "telebirr" ? both(+o.paid ? `Paid with telebirr (ETB ${money(o.paid)})` : "telebirr", +o.paid ? `በቴሌብር ተከፍሏል (${money(o.paid)} ብር)` : "ቴሌብር")
        : delivery ? both("Cash on delivery", "ሲደርስ በጥሬ ገንዘብ") : dine ? both("Pay at the table", "በጠረጴዛው ላይ") : both("Pay when you pick it up", "ሲወስዱ ይከፍላሉ")}</dd></dl>`;
    const hello = both(`Thank you, ${esc(o.name)}`, `እናመሰግናለን፣ ${esc(o.name)}`);
    const again = `<div class="actions"><a class="btn" href="menu.html">${both("Back to the menu", "ወደ ምግብ ዝርዝሩ")}</a></div>`;
    clearTimeout(timer);

    if (o.status === "Awaiting payment") {
      box.innerHTML = `<span class="state wait">${both("Waiting for your telebirr payment", "የቴሌብር ክፍያዎን በመጠበቅ ላይ")}</span><h2>${hello}</h2>
        <p>${both("The kitchen starts as soon as telebirr confirms your payment. This page updates by itself.", "ቴሌብር ክፍያዎን እንዳረጋገጠ ወጥ ቤቱ ይጀምራል። ይህ ገጽ በራሱ ይታደሳል።")}</p>${bill}`;
      if (polls++ < 80) timer = setTimeout(load, polls < 10 ? 3000 : 10000);
      return;
    }
    if (o.status === "Rejected" || o.status === "Cancelled") {
      box.innerHTML = `<span class="state bad">${both("This order is cancelled", "ይህ ትዕዛዝ ተሰርዟል")}</span><h2>${hello}</h2>
        <p>${both(`We're sorry, we could not take this order${o.payment === "telebirr" && +o.paid ? ". Your telebirr payment will be refunded" : ""}. Please call us on ${PHONE}.`,
          `ይቅርታ፣ ይህንን ትዕዛዝ መቀበል አልቻልንም${o.payment === "telebirr" && +o.paid ? "፤ የቴሌብር ክፍያዎ ይመለስልዎታል" : ""}። እባክዎ በ${PHONE} ይደውሉልን።`)}</p>${bill}${again}`;
      return;
    }
    // Kitchen steps
    const at = o.status === "Out for delivery" ? 2 : Math.max(0, STEPS.findIndex(s => s[0] === o.status));
    const steps = STEPS.map((s, i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}">${both(i === 2 && delivery ? "On its way" : s[1], i === 2 && delivery ? "በመንገድ ላይ" : s[2])}</li>`).join("");
    const msg = {
      New: both(`The kitchen has your order. It usually takes about ${esc(o.prepMinutes)} minutes.`, `ወጥ ቤቱ ትዕዛዝዎን ተቀብሏል። ብዙ ጊዜ ${esc(o.prepMinutes)} ደቂቃ ገደማ ይወስዳል።`),
      Preparing: both("Your food is being cooked.", "ምግብዎ እየተዘጋጀ ነው።"),
      Ready: delivery ? both("Your food is ready and leaves shortly.", "ምግብዎ ዝግጁ ነው፤ በቅርቡ ይላካል።") : dine ? both("Your food is ready and on its way to your table.", "ምግብዎ ዝግጁ ነው፤ ወደ ጠረጴዛዎ እየመጣ ነው።") : both("Your food is ready. Come and pick it up, and give this order number.", "ምግብዎ ዝግጁ ነው። መጥተው ይውሰዱ፤ ይህንን የትዕዛዝ ቁጥር ይንገሩ።"),
      "Out for delivery": both("Your food is on its way.", "ምግብዎ በመንገድ ላይ ነው።"),
      Completed: both("Enjoy your meal!", "መልካም ምግብ!"),
    }[o.status] || "";
    box.innerHTML = `<span class="state ok">✓ ${both("Order received", "ትዕዛዝዎ ደርሶናል")}</span><h2>${hello}</h2>
      <ol class="order-steps">${steps}</ol><p class="order-msg">${msg}</p>
      <div class="code">${esc(o.code)}</div>${bill}${o.status === "Completed" ? again : ""}`;
    if (o.status !== "Completed" && polls++ < 400) timer = setTimeout(load, 15000);
  }

  async function load() {
    if (!URL_ || !/^FO-[A-Z0-9]{6}$/.test(code)) { render({ ok: false }); return; }
    try {
      const r = await fetch(`${URL_}?action=order&code=${encodeURIComponent(code)}`);
      render(await r.json());
    } catch (_) {
      timer = setTimeout(load, 8000);
    }
  }
  load();
})();
