(() => {
  document.documentElement.classList.add("js");
  // The Google Apps Script web-app URL is set in config.js (see google-sheet/SETUP.md).
  // While it is empty, forms fall back to opening the visitor's email app.
  const SHEET_URL = window.SELAM_SHEET_URL || "";
  const BOOKING_EMAIL = "info@selamvillage.com"; // fallback only

  /* ================= Ethiopian calendar ================= */
  const ET_MONTHS = ["መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት", "መጋቢት", "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜ"];
  const ET_EPOCH = 1723856;
  const fl = Math.floor;
  const ethToJdn = (y, m, d) => ET_EPOCH + 365 + 365 * (y - 1) + fl(y / 4) + 30 * m + d - 31;
  const jdnToEth = j => {
    const r = (j - ET_EPOCH) % 1461, n = (r % 365) + 365 * fl(r / 1460);
    return { y: 4 * fl((j - ET_EPOCH) / 1461) + fl(r / 365) - fl(r / 1460), m: fl(n / 30) + 1, d: (n % 30) + 1 };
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
  const isoToEth = iso => { const [y, m, d] = iso.split("-").map(Number); return jdnToEth(gregToJdn(y, m, d)); };
  const ethToIso = (y, m, d) => { const g = jdnToGreg(ethToJdn(y, m, d)); return `${g.y}-${pad(g.m)}-${pad(g.d)}`; };
  const ethLabel = e => `${ET_MONTHS[e.m - 1]} ${e.d}, ${e.y} ዓ.ም.`;
  const pagumeDays = y => (y % 4 === 3 ? 6 : 5);

  /* Each date field gets an Ethiopian day / month / year picker shown in Amharic mode */
  const datePickers = [];
  document.querySelectorAll('input[type="date"]').forEach(input => {
    const todayEth = isoToEth(new Date().toISOString().slice(0, 10));
    input.dataset.ethDone = "script"; // ethcal.js leaves this field to the picker below
    const wrap = document.createElement("div");
    wrap.className = "et-date";
    wrap.hidden = true;
    const mk = (name, opts) => {
      const s = document.createElement("select");
      s.setAttribute("aria-label", name);
      s.innerHTML = `<option value="">${name}</option>` + opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
      wrap.appendChild(s);
      return s;
    };
    const day = mk("ቀን", Array.from({ length: 30 }, (_, i) => [i + 1, i + 1]));
    const month = mk("ወር", ET_MONTHS.map((n, i) => [i + 1, n]));
    const year = mk("ዓ.ም.", [0, 1, 2].map(k => [todayEth.y + k, todayEth.y + k]));
    input.after(wrap);
    const syncToInput = () => {
      const y = +year.value, m = +month.value;
      let d = +day.value;
      if (m === 13 && d > pagumeDays(y || todayEth.y)) { d = pagumeDays(y || todayEth.y); day.value = d; }
      input.value = y && m && d ? ethToIso(y, m, d) : "";
      wrap.classList.remove("invalid");
      input.dispatchEvent(new Event("change")); // e.g. the room form refreshes free rooms and the price
    };
    [day, month, year].forEach(s => s.addEventListener("change", syncToInput));
    const syncFromInput = () => {
      if (!input.value) return;
      const e = isoToEth(input.value);
      if (![...year.options].some(o => +o.value === e.y)) year.add(new Option(e.y, e.y));
      day.value = e.d; month.value = e.m; year.value = e.y;
    };
    datePickers.push({ input, wrap, syncFromInput });
  });

  /* ================= Language ================= */
  const nodes = document.querySelectorAll("[data-i18n]");
  const EN = { ...window.SELAM_EN_EXTRA };
  nodes.forEach(n => { if (n.textContent.trim()) EN[n.dataset.i18n] = n.textContent; });
  const phNodes = document.querySelectorAll("[data-i18n-ph]");
  phNodes.forEach(n => { EN[n.dataset.i18nPh] = n.placeholder; });
  const AM = window.SELAM_AM || {};
  let lang = "en";
  const t = key => (lang === "am" ? AM[key] : EN[key]) ?? EN[key] ?? key;
  // Ethiopian time for the Amharic pages: the day starts at 6 in the morning (06:00 = 12 ሰዓት, 14:00 = 8 ሰዓት)
  const etTime = s => String(s || "").replace(/\b(\d{1,2}):(\d{2})\b/g, (_, hh, mm) => {
    const h = +hh % 24, e = ((h - 6) % 12 + 12) % 12 || 12;
    const part = h >= 6 && h < 12 ? "ጠዋት" : h >= 12 && h < 18 ? "ከሰዓት በኋላ" : h >= 18 ? "ማታ" : "ሌሊት";
    return `${part} ${e}${mm !== "00" ? ":" + mm : ""} ሰዓት`;
  });
  // times as the visitor reads them: 24-hour clock in English, Ethiopian time in Amharic
  const tm = s => (lang === "am" ? etTime(s) : String(s || ""));

  function setLang(next) {
    lang = next === "am" ? "am" : "en";
    document.documentElement.lang = lang;
    nodes.forEach(n => { n.textContent = t(n.dataset.i18n); });
    phNodes.forEach(n => { n.placeholder = t(n.dataset.i18nPh); });
    document.querySelectorAll(".lang-toggle button").forEach(b => b.classList.toggle("active", b.dataset.lang === lang));
    datePickers.forEach(p => {
      const am = lang === "am";
      p.wrap.hidden = !am;
      p.input.hidden = am;
      if (am) p.syncFromInput();
    });
    document.querySelectorAll(".form-status").forEach(s => { if (s.dataset.key) s.textContent = t(s.dataset.key); });
    if (window.EthCal) EthCal.refresh(); // dates on the page: the Ethiopian calendar in Amharic
    try { localStorage.setItem("selam-lang", lang); } catch (_) {}
    document.dispatchEvent(new Event("selam:lang")); // parts drawn by script (room prices and hours) redraw in the new language
  }
  document.querySelectorAll(".lang-toggle button").forEach(b => b.addEventListener("click", () => setLang(b.dataset.lang)));
  if (window.EthCal) EthCal.auto(() => lang);
  let saved = null;
  try { saved = localStorage.getItem("selam-lang"); } catch (_) {}
  setLang(saved === "am" ? "am" : "en");

  /* ================= Visitor counter (Google Sheet "Visits" tab, shown on admin.html) ================= */
  // Only a random id kept in this browser: no name, no IP address, no cookies.
  // The admin page can switch counting off for the owner's own devices.
  if (SHEET_URL) {
    try {
      if (localStorage.getItem("selam-admin-ignore") !== "1") {
        let vid = localStorage.getItem("selam-vid"), isNew = false;
        if (!vid) { vid = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("selam-vid", vid); isNew = true; }
        let ref = "";
        try { const r = document.referrer && new URL(document.referrer); if (r && r.host !== location.host) ref = r.host.replace(/^www\./, ""); } catch (_) {}
        const body = JSON.stringify({
          action: "visit", page: location.pathname.split("/").pop() || "index.html", vid, isNew, lang, ref,
          device: matchMedia("(max-width: 768px)").matches ? "Mobile" : "Computer",
        });
        if (!(navigator.sendBeacon && navigator.sendBeacon(SHEET_URL, body))) {
          fetch(SHEET_URL, { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain;charset=utf-8" }, body }).catch(() => {});
        }
      }
    } catch (_) {}
  }

  /* ================= Nav ================= */
  const burger = document.getElementById("burger");
  const links = document.getElementById("navLinks");
  burger.addEventListener("click", () => { burger.classList.toggle("open"); links.classList.toggle("open"); });
  links.querySelectorAll("a").forEach(a => a.addEventListener("click", () => {
    burger.classList.remove("open"); links.classList.remove("open");
  }));

  /* ================= Menu tabs ================= */
  const tabs = document.querySelectorAll(".tab");
  tabs.forEach(tab => tab.addEventListener("click", () => {
    tabs.forEach(x => x.classList.toggle("active", x === tab));
    document.querySelectorAll(".menu-panel").forEach(p => p.classList.toggle("active", p.dataset.panel === tab.dataset.tab));
  }));

  /* ================= Menu from the Google Sheet (edited on admin.html) ================= */
  // menu.html keeps the dishes written in the page; once the menu has been saved from the admin page,
  // the sheet's version replaces them (the last copy is kept in the browser so it shows instantly).
  const menuPanels = document.querySelectorAll(".menu-panel[data-panel]");
  if (menuPanels.length && SHEET_URL) {
    const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const both = (en, am) => `<span class="lang-en">${esc(en || am)}</span><span class="lang-am">${esc(am || en)}</span>`;
    const tagClass = { signature: "hot", spicy: "hot", special: "hot", vegetarian: "veg", vegan: "veg" };
    const renderMenu = menu => {
      menuPanels.forEach(panel => {
        const cat = panel.dataset.panel;
        const items = menu.items.filter(it => it.cat === cat);
        const tab = document.querySelector(`.tab[data-tab="${cat}"]`);
        if (tab) tab.style.display = items.length ? "" : "none";
        const cover = menu.covers && menu.covers[cat];
        const coverImg = panel.querySelector(".panel-img img");
        if (cover && coverImg) coverImg.src = cover;
        panel.querySelector(".panel-dishes").innerHTML = items.map(it => {
          const tag = it.tag ? `<span class="tag ${tagClass[it.tag] || ""}">${both(EN["tag." + it.tag] || it.tag, AM["tag." + it.tag])}</span>` : "";
          const text = `<div class="dish-head"><h3>${both(it.nameEn, it.nameAm)}</h3>${tag}</div><p>${both(it.descEn, it.descAm)}</p>`;
          const id = it.id ? ` data-id="${esc(it.id)}"` : "";
          return it.photo
            ? `<article class="dish has-thumb"${id}><span class="dish-thumb ph"><img src="${esc(it.photo)}" alt="" loading="lazy" onerror="this.remove()"></span><div class="dish-text">${text}</div></article>`
            : `<article class="dish"${id}>${text}</article>`;
        }).join("");
      });
      const active = document.querySelector(".tab.active");
      if (active && active.style.display === "none") { const first = [...document.querySelectorAll(".tab")].find(x => x.style.display !== "none"); if (first) first.click(); }
      document.dispatchEvent(new CustomEvent("selam:menu", { detail: menu })); // online ordering (order.js)
    };
    try { const cached = JSON.parse(localStorage.getItem("selam-menu") || "null"); if (cached && cached.items.length) renderMenu(cached); } catch (_) {}
    fetch(SHEET_URL + "?action=menu").then(r => r.json()).then(menu => {
      if (!menu.ok || !Array.isArray(menu.items) || !menu.items.length) return;
      renderMenu(menu);
      try { localStorage.setItem("selam-menu", JSON.stringify(menu)); } catch (_) {}
    }).catch(() => {});
  }

  /* ================= Reveal on scroll ================= */
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach(el => io.observe(el));

  /* ================= Choice cards → pre-filled form ================= */
  // Catering packages: [data-pkg] → #inquire select "pkg"; room packages: [data-stay] → #roomForm select "stay"
  const choosers = [
    { attr: "pkg", formId: "inquire", field: "pkg", param: "pkg" },
    { attr: "stay", formId: "roomForm", field: "stay", param: "stay" },
  ];
  choosers.forEach(({ attr, formId, field, param }) => {
    const form = document.getElementById(formId);
    if (!form) return;
    const cards = document.querySelectorAll(`[data-${attr}]`);
    const choose = (value, scroll) => {
      // Room booking: the form only appears once the guest has picked the day or the night package
      if (attr === "stay") {
        if (!["day", "night"].includes(value)) return;
        form.hidden = false;
        form.classList.add("in");
      }
      const sel = form.elements[field];
      if (sel && [...sel.options].some(o => o.value === value)) { sel.value = value; sel.dispatchEvent(new Event("change")); }
      if (attr === "pkg") {
      }
      cards.forEach(c => c.classList.toggle("chosen", c.dataset[attr] === value));
      form.classList.remove("flash"); void form.offsetWidth; form.classList.add("flash");
      if (scroll) form.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => form.elements.name.focus({ preventScroll: true }), scroll ? 650 : 0);
    };
    cards.forEach(card => {
      card.addEventListener("click", () => choose(card.dataset[attr], true));
      card.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(card.dataset[attr], true); }
      });
    });
    const fromUrl = new URLSearchParams(location.search).get(param);
    if (fromUrl) choose(fromUrl, false);
    // ?where=hall (or modern/there) pre-selects the "Where?" field
    const where = new URLSearchParams(location.search).get("where");
    if (where && form.elements.where && [...form.elements.where.options].some(o => o.value === where)) form.elements.where.value = where;
  });

  /* ================= Catering form: At Selam Village → choose the hall; at your place → venue + address ================= */
  const inquire = document.getElementById("inquire");
  if (inquire && inquire.elements.pkg && inquire.elements.where) {
    const where = inquire.elements.where;
    const setVenue = () => {
      const pkg = inquire.elements.pkg.value;
      if (pkg === "inhouse" && where.value === "there") where.value = "hall";
      where.querySelector('option[value="there"]').hidden = pkg === "inhouse";
      const away = pkg === "away" || (pkg !== "inhouse" && where.value === "there");
      inquire.querySelectorAll(".fw-where").forEach(el => { el.hidden = pkg === "away"; el.querySelectorAll("select").forEach(x => { x.disabled = pkg === "away"; }); });
      inquire.querySelectorAll(".fw-away").forEach(el => { el.hidden = !away; el.querySelectorAll("input, select").forEach(x => { x.disabled = !away; }); });
    };
    where.addEventListener("change", setVenue);
    inquire.elements.pkg.addEventListener("change", setVenue);
    setVenue();
  }

  /* ================= Meat supply form: typing a quantity ticks that meat; unticking clears it ================= */
  document.querySelectorAll(".meat-row").forEach(row => {
    const box = row.querySelector('input[type="checkbox"]'), kg = row.querySelector('input[type="number"]');
    kg.addEventListener("input", () => { if (kg.value) box.checked = true; row.closest("fieldset").classList.remove("invalid"); });
    box.addEventListener("change", () => { if (!box.checked) kg.value = ""; row.closest("fieldset").classList.remove("invalid"); });
  });

  /* ================= Booking forms → Google Sheet + email ================= */
  // Column names in the sheet are always English, whatever language the visitor uses
  const FIELD_LABELS = {
    pkg: "Package", room: "Room", where: "Where", type: "Event type", name: "Name", phone: "Phone",
    email: "Email", date: "Event date", checkin: "Check in", checkout: "Check out",
    guests: "Guests", rooms: "Rooms", msg: "Message", offers: "Offers by email",
    business: "Business", btype: "Business type", ox: "Ox", ox_kg: "Ox kg per delivery",
    goat: "Goat", goat_kg: "Goat kg per delivery", lamb: "Lamb", lamb_kg: "Lamb kg per delivery",
    cuts: "Cuts", freq: "How often", address: "Delivery address",
    venue: "Venue", venue_address: "Venue address",
    nationality: "Nationality", home: "Home address", idtype: "ID type", idnumber: "ID number", stay: "Stay type",
  };

  document.querySelectorAll('input[type="file"]').forEach(f => f.addEventListener("change", () => f.classList.remove("invalid")));

  /* ================= Rooms: live free rooms, price and payment choice (rooms.html) ================= */
  const roomForm = document.getElementById("roomForm");
  let roomQuote = null; // last answer from the sheet for the chosen dates
  if (roomForm && SHEET_URL) {
    const el = roomForm.elements;
    const box = document.getElementById("availBox");
    const payChoice = document.getElementById("payChoice");
    const submitBtn = roomForm.querySelector('[type="submit"]');
    const fmt = n => Number(n || 0).toLocaleString("en-US");
    const fill = (key, vars) => t(key).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
    const setSubmit = key => { submitBtn.dataset.i18n = key; submitBtn.textContent = t(key); };
    let timer, seq = 0;

    const render = () => {
      const q = roomQuote;
      const stayDay = el.stay.value === "day";
      // the night package includes the day of arrival, from the check-in time set by the hotel
      const nf = document.getElementById("nightFrom");
      if (nf && q && q.checkIn) nf.textContent = fill("pkg.nightCt", { h: tm(q.checkIn) });
      // Package cards: price and hours, and free rooms once dates are chosen (for the package being booked)
      document.querySelectorAll(".pkg-live[data-live]").forEach(p => {
        const ty = q && q.types[0];
        if (!ty) { p.textContent = ""; return; }
        const day = p.dataset.live === "day";
        const price = day ? (ty.priceDay ? fill("av.cardDay", { p: fmt(ty.priceDay), h: tm(q.dayHours) }) : tm(q.dayHours))
          : (ty.priceNight ? fill("av.cardNight", { p: fmt(ty.priceNight), h: tm(q.checkIn) }) : fill("av.checkin", { h: tm(q.checkIn) }));
        const mine = day === stayDay;
        const free = q.valid && mine ? (ty.free > 0 ? fill("av.cardFree", { n: ty.free }) : `<span class="none">${t("av.cardNone")}</span>`) : "";
        p.innerHTML = [price, free].filter(Boolean).join(" · ");
      });
      if (!q || !q.valid) {
        box.hidden = false;
        box.className = "full avail";
        box.textContent = q ? t("av.dates") : t("av.loading");
        payChoice.hidden = true;
        setSubmit("form.submit");
        return;
      }
      const ty = q.types[0];
      const rooms = Math.max(1, +el.rooms.value || 1);
      box.hidden = false;
      if (!ty || ty.free < rooms) {
        box.className = "full avail bad";
        box.textContent = !ty || ty.free === 0 ? t("av.none") : fill("av.few", { n: ty.free });
        payChoice.hidden = true;
        setSubmit("form.submit");
        return;
      }
      const total = ty.total * rooms;
      const line = stayDay ? fill("av.day", { h: tm(q.dayHours), p: fmt(ty.priceDay) }) : fill("av.nights", { n: q.nights, p: fmt(ty.priceNight) });
      box.className = "full avail";
      box.innerHTML = `<b>${fill("av.free", { n: ty.free })}</b><br>` +
        (total > 0 ? `${line}${rooms > 1 ? fill("av.rooms", { n: rooms }) : ""}<span class="total">${fill("av.total", { t: fmt(total) })}</span>` : t("av.ask"));
      payChoice.hidden = !(q.payOnline && total > 0);
      const online = !payChoice.hidden && roomForm.querySelector('input[name="payment"]:checked').value === "telebirr";
      setSubmit(online ? "pay.go" : "form.submit");
    };
    roomForm.renderQuote = render;

    const refresh = () => {
      const stayDay = el.stay.value === "day";
      roomForm.querySelectorAll(".fw-night").forEach(x => { x.hidden = stayDay; x.querySelectorAll("input").forEach(i => { i.disabled = stayDay; }); });
      const ci = el.checkin.value, co = stayDay ? ci : el.checkout.value;
      const my = ++seq;
      clearTimeout(timer);
      timer = setTimeout(() => {
        fetch(`${SHEET_URL}?action=rooms&stay=${stayDay ? "day" : "night"}&ci=${encodeURIComponent(ci)}&co=${encodeURIComponent(co)}`)
          .then(r => r.json()).then(q => { if (my === seq && q.ok) { roomQuote = q; render(); } }).catch(() => {});
      }, 250);
      render();
      document.addEventListener("selam:lang", render);
    };
    ["stay", "checkin", "checkout", "rooms"].forEach(n => el[n].addEventListener("change", refresh));
    el.rooms.addEventListener("input", render);
    // At most 2 guests in a room: more guests add a room; fewer rooms lower the guests
    const MAX_PER_ROOM = 2;
    el.guests.addEventListener("change", () => {
      const g = Math.min(20, Math.max(1, Math.round(+el.guests.value || 1))), r = Math.max(1, +el.rooms.value || 1);
      el.guests.value = g;
      if (g > MAX_PER_ROOM * r) { el.rooms.value = Math.min(10, Math.ceil(g / MAX_PER_ROOM)); refresh(); }
    });
    el.rooms.addEventListener("change", () => {
      const r = Math.max(1, +el.rooms.value || 1);
      if (+el.guests.value > MAX_PER_ROOM * r) el.guests.value = MAX_PER_ROOM * r;
    });
    roomForm.querySelectorAll('input[name="payment"]').forEach(r => r.addEventListener("change", render));
    document.querySelectorAll(".lang-toggle button").forEach(b => b.addEventListener("click", render));
    refresh();
  }

  // ID document for the room form: photos are shrunk (max 2000 px JPEG), PDFs are sent as they are (max 5 MB)
  const readDoc = file => new Promise((resolve, reject) => {
    if (!file) return reject(new Error("doc.err"));
    const toBase64 = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.readAsDataURL(blob); });
    if (file.type === "application/pdf") {
      if (file.size > 5 * 1024 * 1024) return reject(new Error("doc.big"));
      return toBase64(file).then(data => resolve({ name: file.name, mime: file.type, data }));
    }
    if (!/^image\//.test(file.type)) return reject(new Error("doc.err"));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve({ name: file.name, mime: "image/jpeg", data: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("doc.err")); };
    img.src = url;
  });
  document.querySelectorAll("form.booking-form").forEach(form => {
    const status = form.querySelector(".form-status");
    const button = form.querySelector('[type="submit"]');
    const say = (key, isError) => {
      status.classList.toggle("error", !!isError);
      status.dataset.key = key;
      status.textContent = t(key);
    };
    form.addEventListener("submit", async e => {
      e.preventDefault();
      let ok = true;
      form.querySelectorAll("[required]:not(:disabled)").forEach(f => {
        const bad = !f.value.trim() || (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value.trim()));
        f.classList.toggle("invalid", bad);
        const et = f.nextElementSibling;
        if (et && et.classList.contains("et-date")) et.classList.toggle("invalid", bad);
        if (bad) ok = false;
      });
      if (!ok) {
        const bad = [...form.querySelectorAll(".invalid")].filter(x => x.matches("input, select, textarea"));
        return say(bad.length === 1 && bad[0].type === "file" ? "doc.err" : "form.err", true);
      }
      if (form === roomForm && roomQuote && roomQuote.valid) {
        const ty = roomQuote.types[0];
        if (!ty || ty.free < Math.max(1, +form.elements.rooms.value || 1)) return say("err.norooms", true);
      }
      if (form === roomForm && +form.elements.guests.value > 2 * Math.max(1, +form.elements.rooms.value || 1)) {
        form.elements.guests.classList.add("invalid");
        return say("err.guests", true);
      }
      // "Tick at least one" groups (meat supply: ox / goat / lamb)
      for (const group of form.querySelectorAll("[data-need-one]")) {
        if (group.disabled || group.closest("[hidden]")) continue;
        const none = !group.querySelector('input[type="checkbox"]:checked');
        group.classList.toggle("invalid", none);
        if (none) return say("meat.err", true);
      }

      const valueOf = (el, english) => {
        if (el.type === "checkbox") return el.checked ? (english ? "Yes" : "✓") : "";
        if (el.tagName === "SELECT") {
          const opt = el.options[el.selectedIndex];
          return english ? (EN[opt.dataset.i18n] || opt.text) : opt.text;
        }
        if (el.type === "date" && el.value) return `${el.value} (${ethLabel(isoToEth(el.value))})`;
        return el.value.trim();
      };
      const fields = [];
      [...form.elements].forEach(el => {
        if (!el.name || el.type === "submit" || el.type === "file" || el.type === "radio" || el.name === "website" || el.disabled) return;
        if (el.type === "checkbox" && !el.checked) return;
        fields.push([FIELD_LABELS[el.name] || el.name, valueOf(el, true) || "-"]);
      });
      fields.push(["Language", lang === "am" ? "Amharic" : "English"]);
      // The same details as the visitor saw them (their language), for their confirmation email
      const shown = [];
      [...form.elements].forEach(el => {
        if (!el.name || el.type === "submit" || el.type === "file" || el.type === "radio" || el.name === "website" || el.disabled) return;
        if (el.type === "checkbox" && !el.checked) return;
        const label = el.closest("label")?.querySelector("span")?.textContent.trim() || FIELD_LABELS[el.name] || el.name;
        let v = valueOf(el, false);
        if (el.type === "date" && el.value) v = lang === "am" ? ethLabel(isoToEth(el.value)) : el.value;
        // Meat supply: show "Ox (beef): 50 kg" in the customer's email instead of a separate kg line
        if (el.name.endsWith("_kg")) return;
        if (el.type === "checkbox") { const kg = form.elements[el.name + "_kg"]?.value; v = kg ? `${kg} kg` : "✓"; }
        if (v) shown.push([label, v]);
      });
      const summaryNames = (form.dataset.subjectFields || "").split(",").filter(Boolean);
      const summary = [form.elements.name.value.trim(), ...summaryNames.map(n => valueOf(form.elements[n], true))].join(" | ");

      if (!SHEET_URL) {
        // Fallback: open the visitor's email app
        const subject = (form.dataset.subject || "Booking request") + " | " + summary;
        const body = fields.map(([k, v]) => `${k}: ${v}`).join("\n");
        say("form.ok");
        window.location.href = `mailto:${BOOKING_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        return;
      }
      button.disabled = true;
      say("form.sending");
      const docInput = form.querySelector('input[type="file"][name="doc"]');
      let doc = null;
      if (docInput) {
        try { doc = await readDoc(docInput.files[0]); } catch (err) {
          docInput.classList.add("invalid");
          button.disabled = false;
          return say(err.message === "doc.big" ? "doc.big" : "doc.err", true);
        }
        docInput.classList.remove("invalid");
      }
      const payBox = form.querySelector("#payChoice");
      const payment = payBox && !payBox.hidden ? form.querySelector('input[name="payment"]:checked').value : "hotel";
      const payload = {
        form: form.id === "roomForm" ? "Rooms" : form.id === "meatForm" ? "Meat" : "Catering",
        summary, fields, shown, lang, doc, payment, site: location.href,
        website: form.elements.website ? form.elements.website.value : "",
      };
      try {
        if (doc) {
          // Room bookings: read the answer, so a refused booking (e.g. a bad document) is not shown as sent
          const res = await fetch(SHEET_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) });
          const out = await res.json();
          if (!out.ok) throw new Error(out.error);
          if (out.payUrl) { say("pay.redirect"); window.location.href = out.payUrl; return; }
          if (out.payError) { say("pay.err"); form.reset(); return; }
        } else await fetch(SHEET_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(payload),
        });
        say(form.dataset.sentKey || "form.sent");
        form.reset();
        form.querySelectorAll(".et-date select").forEach(sel => { sel.value = ""; });
        document.querySelectorAll(".pkg.chosen").forEach(c => c.classList.remove("chosen"));
        if (form.elements.pkg) form.elements.pkg.dispatchEvent(new Event("change"));
        if (form.elements.stay) form.elements.stay.dispatchEvent(new Event("change"));
      } catch (err) {
        const code = String(err && err.message);
        say(/^DOC_/.test(code) ? (code === "DOC_TOO_LARGE" ? "doc.big" : "doc.err") : code === "NO_ROOMS" ? "err.norooms" : code === "PAST_DATE" ? "err.past" : code === "TOO_MANY_GUESTS" ? "err.guests" : "form.fail", true);
      } finally {
        button.disabled = false;
      }
    });
  });
})();

/* Background videos: don't autoplay for visitors who prefer reduced motion */
if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.querySelectorAll("video[autoplay]").forEach(v => { v.removeAttribute("autoplay"); v.pause(); });
}
