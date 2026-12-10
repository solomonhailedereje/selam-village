/* Guest reviews on the home page: shows the published reviews (Google Sheet "Reviews" tab) and sends new ones.
   New reviews are not shown straight away: a staff member publishes them in the admin page (Reviews). */
(() => {
  const SHEET_URL = window.SELAM_SHEET_URL || "";
  const section = document.getElementById("reviews");
  const form = document.getElementById("reviewForm");
  if (!section || !form) return;

  const TEXT = {
    en: {
      loading: "Loading reviews…",
      none: "No reviews yet. Be the first to tell others about your visit!",
      soon: "Guest reviews will appear here soon.",
      fail: "Reviews could not be loaded right now.",
      count: n => (n === 1 ? "1 review" : `${n} reviews`),
      outOf: "out of 5",
      reply: "Reply from Selam Village",
      readMore: "Read more",
      sending: "Sending…",
      sent: "Thank you! Your review will appear here after a quick check by our team.",
      offline: "Reviews can't be sent from the website yet. Please email info@selamvillage.com.",
      failed: "Sorry, your review could not be sent. Please try again.",
      REVIEW_RATING: "Please choose a rating from 1 to 5 stars.",
      REVIEW_NAME: "Please write your name.",
      REVIEW_SHORT: "Please write a few more words (at least 10 letters).",
      REVIEW_EMAIL: "Please check the email address, or leave it empty.",
      REVIEW_TOO_MANY: "You have sent several reviews already. Please try again later.",
    },
    am: {
      loading: "አስተያየቶች በመጫን ላይ…",
      none: "እስካሁን አስተያየት የለም። ስለ ጉብኝትዎ ለሌሎች የመጀመሪያው ይሁኑ!",
      soon: "የእንግዶች አስተያየቶች በቅርቡ እዚህ ይታያሉ።",
      fail: "አስተያየቶቹ አሁን ሊጫኑ አልቻሉም።",
      count: n => `${n} አስተያየቶች`,
      outOf: "ከ5",
      reply: "ከሰላም ቪሌጅ የተሰጠ ምላሽ",
      readMore: "ተጨማሪ ያንብቡ",
      sending: "በመላክ ላይ…",
      sent: "እናመሰግናለን! አስተያየትዎ ቡድናችን በአጭሩ ካየው በኋላ እዚህ ይታያል።",
      offline: "አስተያየቶች ከድረ ገጹ ገና መላክ አይችሉም። እባክዎ ወደ info@selamvillage.com ኢሜይል ይላኩ።",
      failed: "ይቅርታ፣ አስተያየትዎ ሊላክ አልቻለም። እባክዎ እንደገና ይሞክሩ።",
      REVIEW_RATING: "እባክዎ ከ1 እስከ 5 ኮከብ ደረጃ ይምረጡ።",
      REVIEW_NAME: "እባክዎ ስምዎን ይጻፉ።",
      REVIEW_SHORT: "እባክዎ ጥቂት ተጨማሪ ቃላት ይጻፉ (ቢያንስ 10 ፊደላት)።",
      REVIEW_EMAIL: "እባክዎ የኢሜይል አድራሻውን ያረጋግጡ ወይም ባዶ ይተዉት።",
      REVIEW_TOO_MANY: "ብዙ አስተያየቶችን አስቀድመው ልከዋል። እባክዎ ቆይተው እንደገና ይሞክሩ።",
    },
  };
  const VISIT_KEYS = { Restaurant: "rv.v.restaurant", Rooms: "rv.v.rooms", "Halls & events": "rv.v.halls", Catering: "rv.v.catering", "Meat supply": "rv.v.meat" };
  const lang = () => (document.documentElement.lang === "am" ? "am" : "en");
  const T = key => TEXT[lang()][key] ?? TEXT.en[key];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const visitName = v => (lang() === "am" && window.SELAM_AM && window.SELAM_AM[VISIT_KEYS[v]]) || v;
  const stars = n => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
  const when = iso => {
    const d = new Date(iso + "T12:00:00");
    if (isNaN(d)) return iso;
    if (lang() === "am" && window.EthCal) return EthCal.monthOfDay(iso);
    try { return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }); } catch (_) { return iso.slice(0, 7); }
  };

  const $ = id => document.getElementById(id);
  let data = null, shown = 6, state = SHEET_URL ? "loading" : "soon";

  function render() {
    const list = $("rvList");
    if (!data) {
      $("rvSummary").hidden = true;
      $("rvMore").hidden = true;
      list.innerHTML = `<p class="rv-empty">${esc(T(state))}</p>`;
      return;
    }
    $("rvSummary").hidden = !data.count;
    if (data.count) {
      $("rvAvg").textContent = data.average.toFixed(1);
      $("rvAvgStars").textContent = stars(data.average);
      $("rvCount").textContent = `${T("outOf")} · ${T("count")(data.count)}`;
      $("rvBars").innerHTML = [5, 4, 3, 2, 1].map(n => {
        const c = data.stars[n - 1] || 0;
        return `<div class="rv-bar"><span>${n} ★</span><i><b style="width:${data.count ? Math.round((c / data.count) * 100) : 0}%"></b></i><span>${c}</span></div>`;
      }).join("");
    }
    list.innerHTML = data.reviews.length ? data.reviews.slice(0, shown).map(r => `
      <article class="rv-card">
        <header><span class="rv-stars" aria-label="${r.rating} / 5">${stars(r.rating)}</span><span class="rv-visit">${esc(visitName(r.visit))}</span></header>
        <p class="rv-text${r.text.length > 320 ? " long" : ""}">${esc(r.text)}</p>
        ${r.text.length > 320 ? `<button type="button" class="rv-read">${esc(T("readMore"))}</button>` : ""}
        <footer><b>${esc(r.name)}</b> · <time datetime="${esc(r.date)}">${esc(when(r.date))}</time></footer>
        ${r.reply ? `<div class="rv-reply"><b>${esc(T("reply"))}</b><p>${esc(r.reply)}</p></div>` : ""}
      </article>`).join("") : `<p class="rv-empty">${esc(T("none"))}</p>`;
    list.querySelectorAll(".rv-read").forEach(b => b.addEventListener("click", () => { b.previousElementSibling.classList.remove("long"); b.remove(); }));
    $("rvMore").hidden = data.reviews.length <= shown;
  }
  $("rvMore").addEventListener("click", () => { shown += 6; render(); });

  function load() {
    if (!SHEET_URL) return render();
    fetch(SHEET_URL + "?action=reviews").then(r => r.json()).then(d => {
      if (!d || !d.ok) throw new Error("bad");
      data = d;
      render();
    }).catch(() => { state = "fail"; render(); });
  }

  // Sending a review
  const status = form.querySelector(".form-status");
  const button = form.querySelector('[type="submit"]');
  let statusKey = "";
  const say = (key, isError) => {
    statusKey = key;
    status.classList.toggle("error", !!isError);
    status.textContent = key ? T(key) : "";
  };
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const f = form.elements;
    const rating = form.querySelector('input[name="rating"]:checked');
    $("rvPick").classList.toggle("invalid", !rating);
    f.name.classList.toggle("invalid", !f.name.value.trim());
    f.text.classList.toggle("invalid", f.text.value.trim().length < 10);
    const badEmail = f.email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim());
    f.email.classList.toggle("invalid", !!badEmail);
    if (!rating) return say("REVIEW_RATING", true);
    if (!f.name.value.trim()) return say("REVIEW_NAME", true);
    if (f.text.value.trim().length < 10) return say("REVIEW_SHORT", true);
    if (badEmail) return say("REVIEW_EMAIL", true);
    if (!SHEET_URL) return say("offline", true);
    let vid = "";
    try { vid = localStorage.getItem("selam-vid") || ""; } catch (_) {}
    button.disabled = true;
    say("sending");
    try {
      const res = await fetch(SHEET_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ form: "Review", rating: +rating.value, name: f.name.value, visit: f.visit.value, text: f.text.value,
          email: f.email.value, offers: !!(f.offers && f.offers.checked), website: f.website.value, lang: lang(), vid }),
      });
      const out = await res.json();
      if (!out.ok) throw new Error(out.error);
      form.reset();
      say("sent");
    } catch (err) {
      const code = String(err && err.message);
      say(TEXT.en[code] ? code : "failed", true);
    } finally {
      button.disabled = false;
    }
  });

  // Follow the language switch (script.js sets <html lang>)
  new MutationObserver(() => { render(); if (statusKey) status.textContent = T(statusKey); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  render();
  // Load when the section comes near the screen
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: "400px" });
    io.observe(section);
  } else load();
})();
