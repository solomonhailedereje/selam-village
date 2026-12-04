/* booking.html: the guest comes back here from telebirr (or opens it later with their code).
   Shows whether the booking is paid and confirmed, and then the QR code to show at reception. */
(() => {
  const URL_ = window.SELAM_SHEET_URL || "";
  const box = document.getElementById("booking");
  const params = new URLSearchParams(location.search);
  const code = (params.get("code") || "").toUpperCase();
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const both = (en, am) => `<span class="lang-en">${en}</span><span class="lang-am">${am}</span>`;
  // Ethiopian time for the Amharic pages: the day starts at 6 in the morning (06:00 = 12 ሰዓት, 14:00 = 8 ሰዓት)
  const etTime = s => String(s || "").replace(/\b(\d{1,2}):(\d{2})\b/g, (_, hh, mm) => {
    const h = +hh % 24, e = ((h - 6) % 12 + 12) % 12 || 12;
    const part = h >= 6 && h < 12 ? "ጠዋት" : h >= 12 && h < 18 ? "ከሰዓት በኋላ" : h >= 18 ? "ማታ" : "ሌሊት";
    return `${part} ${e}${mm !== "00" ? ":" + mm : ""} ሰዓት`;
  });
  const money = v => (v !== "" && v != null ? Number(v).toLocaleString("en-US") : "");
  let polls = 0, timer;

  const qrImg = text => {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    return q.createDataURL(8, 32);
  };

  function render(b) {
    if (!b.ok) {
      box.innerHTML = `<span class="state bad">${both("Booking not found", "ማስያዣው አልተገኘም")}</span>
        <p>${both("Please check the link in your email, or call us on +251 95 831 2525.", "እባክዎ በኢሜይልዎ ያለውን ሊንክ ይመልከቱ ወይም በ+251 95 831 2525 ይደውሉልን።")}</p>`;
      return;
    }
    const day = /day/i.test(b.stay || "");
    const details = [
      [both("Booking code", "የማስያዣ ኮድ"), esc(b.code)],
      [both("Package", "ጥቅል"), day ? both(`Day package (${esc(b.dayHours)})`, `የቀን ጥቅል (${esc(etTime(b.dayHours))})`) : both("Night package", "የአዳር ጥቅል")],
      [day ? both("Date", "ቀን") : both("Check in", "መግቢያ"), esc(b.checkIn) + (day ? "" : ` · ${both(`from ${esc(b.checkInTime)}`, `${esc(etTime(b.checkInTime))} ጀምሮ`)}`)],
      day ? null : [both("Check out", "መውጫ"), `${esc(b.checkOut)} · ${both(`by ${esc(b.checkOutTime)}`, `እስከ ${esc(etTime(b.checkOutTime))}`)}`],
      +b.rooms > 1 ? [both("Rooms", "ክፍሎች"), esc(b.rooms)] : null,
      b.price ? [both("Price", "ዋጋ"), both(`ETB ${money(b.price)}`, `${money(b.price)} ብር`)] : null,
      b.paid ? [both("Paid", "የተከፈለ"), both(`ETB ${money(b.paid)}${b.payment === "telebirr" ? " (telebirr)" : ""}`, `${money(b.paid)} ብር${b.payment === "telebirr" ? " (ቴሌብር)" : ""}`)] : null,
    ].filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
    const hello = both(`Hello ${esc(b.name)}`, `ጤና ይስጥልኝ ${esc(b.name)}`);

    if (["Confirmed", "Checked in", "Checked out"].includes(b.status)) {
      clearTimeout(timer);
      box.innerHTML = `<span class="state ok">✓ ${both("Your room is confirmed", "ክፍልዎ ተረጋግጧል")}</span>
        <h2>${hello}</h2>
        <p>${both(`Show this QR code at reception when you arrive. We have also emailed it to ${esc(b.email)}.`,
          `ሲደርሱ ይህንን QR ኮድ ለእንግዳ መቀበያ ያሳዩ። በ${esc(b.email)} ኢሜይልም ልከንልዎታል።`)}</p>
        <img class="qr" src="${qrImg(b.code)}" alt="QR code ${esc(b.code)}" width="240" height="240">
        <div class="code">${esc(b.code)}</div>
        <dl>${details}</dl>
        <div class="actions">
          <a class="btn" download="Selam-Village-${esc(b.code)}.gif" href="${qrImg(b.code)}">${both("Save the QR code", "QR ኮዱን ያስቀምጡ")}</a>
          <button type="button" class="btn btn-ghost" onclick="print()">${both("Print", "ያትሙ")}</button>
        </div>`;
      return;
    }
    if (b.status === "Awaiting payment") {
      box.innerHTML = `<span class="state wait">${both("Waiting for your telebirr payment", "የቴሌብር ክፍያዎን በመጠበቅ ላይ")}</span>
        <h2>${hello}</h2>
        <p>${both("Your room is held for you while you pay. This page updates by itself once telebirr confirms the payment.",
          "እየከፈሉ ሳሉ ክፍልዎ ተይዞልዎታል። ቴሌብር ክፍያውን ሲያረጋግጥ ይህ ገጽ በራሱ ይታደሳል።")}</p>
        <dl>${details}</dl>`;
      if (polls++ < 60) timer = setTimeout(load, polls < 10 ? 3000 : 10000);
      return;
    }
    if (b.status === "Pending") {
      box.innerHTML = `<span class="state wait">${both("Booking received", "ማስያዣዎ ደርሶናል")}</span><h2>${hello}</h2>
        <p>${both("We'll call you shortly to confirm. Once your room is confirmed, your QR code is emailed to you and shown here.",
          "ለማረጋገጥ በቅርቡ እንደውልልዎታለን። ክፍልዎ ሲረጋገጥ QR ኮድዎ በኢሜይል ይላክልዎታል፤ እዚህም ይታያል።")}</p><dl>${details}</dl>`;
      return;
    }
    box.innerHTML = `<span class="state bad">${both("This booking is cancelled", "ይህ ማስያዣ ተሰርዟል")}</span><h2>${hello}</h2>
      <p>${both("The payment was not completed, so the room was released. You can book again, or call us on +251 95 831 2525.",
        "ክፍያው ስላልተጠናቀቀ ክፍሉ ተለቋል። እንደገና ማስያዝ ወይም በ+251 95 831 2525 መደወል ይችላሉ።")}</p>
      <dl>${details}</dl><div class="actions"><a class="btn" href="rooms.html?stay=${day ? "day" : "night"}">${both("Book again", "እንደገና ያስይዙ")}</a></div>`;
  }

  async function load() {
    if (!URL_ || !/^SV-[A-Z0-9]{6}$/.test(code)) { render({ ok: false }); return; }
    try {
      const r = await fetch(`${URL_}?action=booking&code=${encodeURIComponent(code)}`);
      render(await r.json());
    } catch (_) {
      timer = setTimeout(load, 5000);
    }
  }
  load();
})();
