/* menu.html: online food ordering. Shows prices and "Add" buttons on dishes the owner has opened for
   online orders (admin page → Menu), a basket bar, and the checkout. Prices are checked again by the server. */
(() => {
  const URL_ = window.SELAM_SHEET_URL || "";
  if (!URL_ || !document.querySelector(".menu-panel")) return;
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const both = (en, am) => `<span class="lang-en">${en}</span><span class="lang-am">${am}</span>`;
  const money = v => Number(v || 0).toLocaleString("en-US");
  const etb = v => both(`ETB ${money(v)}`, `${money(v)} ብር`);
  const isAm = () => document.documentElement.lang === "am";
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch (_) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  };

  let menu = null, dishes = {}, settings = {};
  let cart = store.get("selam-cart", {});

  // Basket bar + checkout dialog
  document.body.insertAdjacentHTML("beforeend", `
    <div class="cart-bar" id="cartBar" hidden>
      <span id="cartSum"></span>
      <a class="cart-track" id="cartTrack" hidden></a>
      <button type="button" class="btn" id="cartOpen">${both("View order", "ትዕዛዙን ይመልከቱ")}</button>
    </div>
    <dialog class="checkout" id="checkout" aria-labelledby="coTitle">
      <form id="coForm" novalidate>
        <div class="co-head"><h2 id="coTitle">${both("Your order", "ትዕዛዝዎ")}</h2><button type="button" class="co-x" data-close aria-label="Close">×</button></div>
        <ul class="order-lines" id="coLines"></ul>
        <fieldset class="co-types" id="coTypes"><legend>${both("How do you want it?", "እንዴት ይፈልጉታል?")}</legend></fieldset>
        <div class="form-grid">
          <label class="fw-half">${both("Full name", "ሙሉ ስም")}<input name="name" autocomplete="name" required maxlength="80"></label>
          <label class="fw-half">${both("Phone", "ስልክ")}<input name="phone" type="tel" autocomplete="tel" required maxlength="30"></label>
          <label class="fw co-only-delivery" hidden>${both("Delivery address (area, street, landmark)", "የማድረሻ አድራሻ (ሰፈር፣ መንገድ፣ ምልክት)")}<textarea name="address" rows="2" maxlength="300"></textarea>
            <small class="field-hint" id="coArea"></small></label>
          <label class="fw-half co-only-dinein" hidden>${both("Table number", "የጠረጴዛ ቁጥር")}<input name="table" maxlength="20" inputmode="numeric"></label>
          <label class="fw">${both("Notes for the kitchen (optional)", "ለወጥ ቤቱ ማስታወሻ (ካለ)")}<textarea name="notes" rows="2" maxlength="500" placeholder=""></textarea></label>
          <input name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
        </div>
        <fieldset class="pay-choice" id="coPay"><legend>${both("Payment", "ክፍያ")}</legend></fieldset>
        <p class="co-total" id="coTotal"></p>
        <button type="submit" class="btn" id="coSubmit"></button>
        <p class="form-status" id="coMsg" role="status"></p>
      </form>
    </dialog>`);
  const bar = document.getElementById("cartBar"), dlg = document.getElementById("checkout"), form = document.getElementById("coForm");
  const msg = document.getElementById("coMsg");

  const count = () => Object.keys(cart).reduce((n, id) => n + (dishes[id] ? cart[id] : 0), 0);
  const subtotal = () => Object.keys(cart).reduce((n, id) => n + (dishes[id] ? cart[id] * dishes[id].price : 0), 0);
  const type = () => (form.elements.type && form.elements.type.value) || "";
  const save = () => { Object.keys(cart).forEach(id => { if (!cart[id]) delete cart[id]; }); store.set("selam-cart", cart); };

  function setQty(id, q) {
    cart[id] = Math.max(0, Math.min(50, q));
    save();
    paint();
  }

  // Price + add button on each dish
  function decorate() {
    document.querySelectorAll(".dish[data-id]").forEach(art => {
      const it = dishes[art.dataset.id];
      let row = art.querySelector(".dish-order");
      if (!it) { if (row) row.remove(); return; }
      if (!row) {
        row = document.createElement("div");
        row.className = "dish-order";
        (art.querySelector(".dish-text") || art).appendChild(row);
      }
      const q = cart[it.id] || 0;
      row.innerHTML = `<b class="dish-price">${etb(it.price)}</b>` + (!settings.open ? "" : it.soldOut
        ? `<span class="sold-out">${both("Finished for today", "ለዛሬ አልቋል")}</span>`
        : settings.veganOnly && !it.vegan ? `<span class="sold-out">${both("Not today: vegan only", "ዛሬ የጾም ብቻ")}</span>`
        : q ? `<span class="qty"><button type="button" data-q="-1" aria-label="One less">−</button><b>${q}</b><button type="button" data-q="1" aria-label="One more">+</button></span>`
          : `<button type="button" class="btn btn-small add" data-q="1">${both("Add", "ይጨምሩ")}</button>`);
      row.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => setQty(it.id, (cart[it.id] || 0) + Number(b.dataset.q))));
    });
  }

  function paint() {
    decorate();
    const last = store.get("selam-last-order", null);
    const track = document.getElementById("cartTrack");
    const recent = last && Date.now() - last.t < 6 * 3600 * 1000;
    track.hidden = !recent;
    if (recent) { track.href = "order.html?code=" + encodeURIComponent(last.code); track.innerHTML = both("Track your last order", "የመጨረሻ ትዕዛዝዎን ይከታተሉ"); }
    const n = count();
    bar.hidden = !settings.open || (!n && !recent);
    document.getElementById("cartOpen").hidden = !n;
    document.getElementById("cartSum").innerHTML = n ? both(`${n} item${n > 1 ? "s" : ""} · ETB ${money(subtotal())}`, `${n} ዓይነት · ${money(subtotal())} ብር`) : "";
    document.body.classList.toggle("has-cart", !bar.hidden);
    if (dlg.open) paintCheckout();
  }

  function paintCheckout() {
    const ids = Object.keys(cart).filter(id => dishes[id] && cart[id]);
    document.getElementById("coLines").innerHTML = ids.length ? ids.map(id => {
      const it = dishes[id];
      return `<li><span>${both(esc(it.nameEn || it.nameAm), esc(it.nameAm || it.nameEn))}
        <span class="qty"><button type="button" data-id="${esc(id)}" data-q="-1" aria-label="One less">−</button><b>${cart[id]}</b><button type="button" data-id="${esc(id)}" data-q="1" aria-label="One more">+</button></span></span>
        <b>${etb(cart[id] * it.price)}</b></li>`;
    }).join("") : `<li class="empty">${both("Your order is empty. Add dishes from the menu.", "ትዕዛዝዎ ባዶ ነው። ከምግብ ዝርዝሩ ይምረጡ።")}</li>`;
    document.querySelectorAll("#coLines [data-q]").forEach(b => b.addEventListener("click", () => setQty(b.dataset.id, (cart[b.dataset.id] || 0) + Number(b.dataset.q))));
    const t = type();
    form.querySelector(".co-only-delivery").hidden = t !== "delivery";
    form.querySelector(".co-only-dinein").hidden = t !== "dinein";
    const fee = t === "delivery" ? +settings.deliveryFee || 0 : 0;
    const sub = subtotal();
    const short = settings.minOrder && sub < settings.minOrder;
    document.getElementById("coTotal").innerHTML = (fee ? `${both("Delivery", "ማድረሻ")}: ${etb(fee)} · ` : "") + `<b>${both("Total", "ጠቅላላ")}: ${etb(sub + fee)}</b>` +
      (short ? `<br><small class="bad">${both(`The smallest order is ETB ${money(settings.minOrder)}.`, `ዝቅተኛው ትዕዛዝ ${money(settings.minOrder)} ብር ነው።`)}</small>` : "");
    const online = form.elements.payment && form.elements.payment.value === "telebirr";
    document.getElementById("coSubmit").innerHTML = online ? both("Pay with telebirr", "በቴሌብር ይክፈሉ") : both("Send my order", "ትዕዛዙን ይላኩ");
  }

  function openCheckout() {
    const types = [["pickup", settings.pickup, "Pickup", "መጥቼ እወስዳለሁ", `Ready in about ${settings.prepMinutes} min`, `በ${settings.prepMinutes} ደቂቃ ገደማ`],
      ["delivery", settings.delivery, "Delivery", "ይድረሰኝ", settings.deliveryFee ? `ETB ${money(settings.deliveryFee)} delivery` : "", settings.deliveryFee ? `ማድረሻ ${money(settings.deliveryFee)} ብር` : ""],
      ["dinein", settings.dineIn, "I'm at a table", "ጠረጴዛ ላይ ነኝ", "Order from your table", "ከጠረጴዛዎ ያዝዙ"]].filter(x => x[1]);
    const prevType = type() || (new URLSearchParams(location.search).get("table") ? "dinein" : types[0][0]);
    document.getElementById("coTypes").innerHTML = `<legend>${both("How do you want it?", "እንዴት ይፈልጉታል?")}</legend>` + types.map(x =>
      `<label class="pay-opt"><input type="radio" name="type" value="${x[0]}"${x[0] === prevType ? " checked" : ""}><span><b>${both(x[2], x[3])}</b><small>${both(esc(x[4]), esc(x[5]))}</small></span></label>`).join("");
    const pays = [];
    if (settings.payOnline) pays.push(["telebirr", "Pay now with telebirr", "አሁን በቴሌብር ይክፈሉ", "The kitchen starts right after payment.", "ከክፍያ በኋላ ወጥ ቤቱ ወዲያው ይጀምራል።"]);
    if (settings.cash) pays.push(["cash", "Pay when you get it", "ሲደርስዎ ይክፈሉ", "Cash or telebirr at the counter, at your table or on delivery.", "በጥሬ ገንዘብ ወይም በቴሌብር፣ በካውንተር፣ በጠረጴዛ ወይም ሲደርስ።"]);
    document.getElementById("coPay").innerHTML = `<legend>${both("Payment", "ክፍያ")}</legend>` + pays.map((x, i) =>
      `<label class="pay-opt"><input type="radio" name="payment" value="${x[0]}"${i === 0 ? " checked" : ""}><span><b>${both(x[1], x[2])}</b><small>${both(x[3], x[4])}</small></span></label>`).join("");
    document.getElementById("coArea").innerHTML = settings.deliveryArea ? both(`We deliver to: ${esc(settings.deliveryArea)}`, `የምናደርስበት፦ ${esc(settings.deliveryArea)}`) : "";
    const me = store.get("selam-orderer", {});
    ["name", "phone", "address"].forEach(k => { if (!form.elements[k].value && me[k]) form.elements[k].value = me[k]; });
    const table = new URLSearchParams(location.search).get("table");
    if (table && !form.elements.table.value) form.elements.table.value = table.slice(0, 20);
    msg.textContent = ""; msg.className = "form-status";
    paintCheckout();
    dlg.showModal();
  }

  document.getElementById("cartOpen").addEventListener("click", openCheckout);
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  form.addEventListener("change", paintCheckout);
  form.addEventListener("input", e => e.target.classList.remove("invalid"));

  const ERR = {
    CLOSED: ["Online ordering is closed right now. Please call us.", "የኦንላይን ትዕዛዝ አሁን ዝግ ነው። እባክዎ ይደውሉልን።"],
    DETAILS: ["Please enter your name and phone number.", "እባክዎ ስምዎንና ስልክ ቁጥርዎን ያስገቡ።"],
    ADDRESS: ["Please enter the delivery address.", "እባክዎ የማድረሻ አድራሻውን ያስገቡ።"],
    TABLE: ["Please enter your table number.", "እባክዎ የጠረጴዛ ቁጥርዎን ያስገቡ።"],
    EMPTY: ["Your order is empty.", "ትዕዛዝዎ ባዶ ነው።"],
    BAD_TYPE: ["This option is not available right now. Please choose another.", "ይህ አማራጭ አሁን የለም። ሌላ ይምረጡ።"],
    PAY_ONLINE_ONLY: ["Please pay with telebirr.", "እባክዎ በቴሌብር ይክፈሉ።"],
    PAY_FAILED: ["telebirr is not answering right now. Please try again, or choose to pay when you get your food.", "ቴሌብር አሁን አይመልስም። እንደገና ይሞክሩ ወይም ምግቡ ሲደርስዎ ለመክፈል ይምረጡ።"],
    NET: ["Could not send your order. Check your internet and try again, or call +251 95 831 2525.", "ትዕዛዙ አልተላከም። ኢንተርኔትዎን አረጋግጠው እንደገና ይሞክሩ፣ ወይም በ+251 95 831 2525 ይደውሉ።"],
  };
  const fail = (en, am) => { msg.className = "form-status error"; msg.innerHTML = both(esc(en), esc(am)); };

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const f = form.elements, t = type();
    const items = Object.keys(cart).filter(id => dishes[id] && cart[id]).map(id => ({ id, qty: cart[id] }));
    form.querySelectorAll(".invalid").forEach(x => x.classList.remove("invalid"));
    const need = [f.name, f.phone].concat(t === "delivery" ? [f.address] : t === "dinein" ? [f.table] : []);
    need.forEach(x => { if (!x.value.trim()) x.classList.add("invalid"); });
    if (!/\d{6,}/.test(f.phone.value.replace(/\D/g, ""))) f.phone.classList.add("invalid");
    if (!items.length) return fail(...ERR.EMPTY);
    if (form.querySelector(".invalid")) return fail("Please fill in the marked fields.", "እባክዎ የተመለከቱትን ቦታዎች ይሙሉ።");
    if (settings.minOrder && subtotal() < settings.minOrder) return fail(`The smallest order is ETB ${money(settings.minOrder)}.`, `ዝቅተኛው ትዕዛዝ ${money(settings.minOrder)} ብር ነው።`);
    const btn = document.getElementById("coSubmit");
    btn.disabled = true;
    msg.className = "form-status"; msg.innerHTML = both("Sending…", "በመላክ ላይ…");
    store.set("selam-orderer", { name: f.name.value.trim(), phone: f.phone.value.trim(), address: f.address.value.trim() });
    try {
      const r = await fetch(URL_, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "Food", order: {
        type: t, items, name: f.name.value, phone: f.phone.value, address: f.address.value, table: f.table.value, notes: f.notes.value,
        payment: f.payment ? f.payment.value : "cash", lang: isAm() ? "am" : "en", site: location.href, website: f.website.value,
      } }) });
      const d = await r.json();
      if (!d.ok) {
        const [code, arg] = String(d.error || "").split(":");
        if (code === "UNAVAILABLE") { refresh(); return fail(`Sorry, ${arg} is not available right now. Please remove it and order again.`, `ይቅርታ፣ ${arg} አሁን የለም። እባክዎ አውጥተው እንደገና ያዝዙ።`); }
        if (code === "HOURS") { refresh(); return fail(`Sorry, online ordering is closed for now${arg ? ` (last orders at ${arg})` : ""}. Please call us.`, `ይቅርታ፣ የኦንላይን ትዕዛዝ አሁን ዝግ ነው${arg ? ` (የመጨረሻ ትዕዛዝ በ${arg})` : ""}። እባክዎ ይደውሉልን።`); }
        if (code === "VEGAN_ONLY") { refresh(); return fail(`Today is a fasting day: only vegan dishes can be ordered online. Please remove ${arg}.`, `ዛሬ የጾም ቀን ነው፦ በኦንላይን የሚታዘዙት የጾም ምግቦች ብቻ ናቸው። እባክዎ ${arg}ን ያውጡ።`); }
        if (code === "MIN_ORDER") return fail(`The smallest order is ETB ${money(arg)}.`, `ዝቅተኛው ትዕዛዝ ${money(arg)} ብር ነው።`);
        return fail(...(ERR[code] || ERR.NET));
      }
      store.set("selam-last-order", { code: d.code, t: Date.now() });
      cart = {}; save();
      location.href = d.payUrl || "order.html?code=" + encodeURIComponent(d.code);
    } catch (_) {
      fail(...ERR.NET);
    } finally {
      btn.disabled = false;
    }
  });

  function use(m) {
    if (!m || !Array.isArray(m.items)) return;
    menu = m;
    settings = m.ordering || {};
    dishes = {};
    const sold = m.soldOut || [];
    m.items.forEach(it => { if (it.id && it.order && it.price !== "" && it.price != null) dishes[it.id] = Object.assign({}, it, { soldOut: sold.indexOf(it.id) >= 0 }); });
    Object.keys(cart).forEach(id => { if (!dishes[id] || dishes[id].soldOut || (settings.veganOnly && !dishes[id].vegan)) delete cart[id]; });
    save();
    const note = document.getElementById("orderNote");
    if (note) note.hidden = !settings.open || !Object.keys(dishes).length;
    // Today's ordering hours / fasting day / closed for tonight
    let info = document.getElementById("orderInfo");
    if (!info && note) { info = document.createElement("p"); info.id = "orderInfo"; info.className = "order-note order-info"; note.after(info); }
    if (info) {
      const parts = [];
      if (settings.open && settings.veganOnly) parts.push(both("<b>Fasting day:</b> online orders are vegan only today.", "<b>የጾም ቀን፦</b> ዛሬ በኦንላይን የሚታዘዙት የጾም ምግቦች ብቻ ናቸው።"));
      if (settings.open && settings.until) parts.push(both(`Online orders until ${settings.until}.`, `የኦንላይን ትዕዛዝ እስከ ${settings.until} ድረስ።`));
      const closedTonight = !settings.open && settings.inHours === false && Object.keys(dishes).length;
      const hrs = settings.from && settings.until ? [`from ${settings.from} to ${settings.until}`, `ከ${settings.from} እስከ ${settings.until}`]
        : settings.until ? [`until ${settings.until}`, `እስከ ${settings.until}`] : settings.from ? [`from ${settings.from}`, `ከ${settings.from} ጀምሮ`] : null;
      if (closedTonight) parts.push(both(`Online ordering is closed right now${hrs ? `. We take online orders every day ${hrs[0]}` : ""}. You can still call us.`,
        `የኦንላይን ትዕዛዝ አሁን ዝግ ነው${hrs ? `። በየቀኑ ${hrs[1]} በኦንላይን እንቀበላለን` : ""}። መደወል ይችላሉ።`));
      info.innerHTML = parts.join(" ");
      info.hidden = !parts.length;
    }
    paint();
  }
  // Sold-out marks change during the day: refresh the menu when the visitor comes back to the tab
  function refresh() {
    fetch(URL_ + "?action=menu&t=" + Date.now()).then(r => r.json()).then(m => { if (m.ok) use(m); }).catch(() => {});
  }
  document.addEventListener("selam:menu", e => use(e.detail));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && menu) refresh(); });
  setInterval(() => { if (!document.hidden && menu) refresh(); }, 5 * 60 * 1000);
})();
