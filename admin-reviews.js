/* Admin page: guest reviews from the website. Publish, hide, reply. The owner only reads (body.viewer hides the buttons;
   the server checks too). Loaded before admin.js; uses window.SelamAdmin once signed in. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  const VISITS = { Restaurant: "Restaurant", Rooms: "Rooms", "Halls & events": "Halls & events", Catering: "Catering", "Meat supply": "Meat supply" };
  const STATUS = { New: "Waiting", Published: "On the website", Hidden: "Hidden" };
  let reviews = null, filter = "New", view = "", timer = null;
  const stars = n => "★".repeat(n) + "☆".repeat(5 - n);
  const canEdit = () => A().can("manager reception");

  async function load() {
    try { reviews = (await A().api("listReviews")).reviews || []; } catch (err) {
      if (view === "reviews") $("#reviewList").innerHTML = `<p class="none error">${esc(err.message)}</p>`;
      return;
    }
    badge();
    if (view === "reviews") render();
  }
  function badge() {
    const n = reviews.filter(r => r.status === "New").length;
    $("#reviewBadge").hidden = !n;
    $("#reviewBadge").textContent = n;
  }

  function render() {
    if (!reviews) return;
    const pub = reviews.filter(r => r.status === "Published");
    const avg = pub.length ? (pub.reduce((n, r) => n + r.rating, 0) / pub.length).toFixed(1) : "–";
    $("#reviewTiles").innerHTML = [["Waiting", reviews.filter(r => r.status === "New").length], ["On the website", pub.length], ["Average on the website", avg],
      ["All reviews", reviews.length]].map(([k, v]) => `<div class="tile"><span>${L(k)}</span><b>${esc(v)}</b></div>`).join("");
    const list = reviews.filter(r => !filter || r.status === filter);
    $("#reviewList").innerHTML = list.length ? list.map(r => `
      <article class="card rv-item st-${esc(r.status.toLowerCase())}" data-id="${esc(r.id)}">
        <header>
          <span class="rv-stars" title="${r.rating} / 5">${stars(r.rating)}</span>
          <b translate="no">${esc(r.name)}</b>
          <span class="sub">${esc(L(VISITS[r.visit] || r.visit))} · ${esc(r.date)}${r.lang === "Amharic" ? " · አማርኛ" : ""}</span>
          <span class="pill">${esc(L(STATUS[r.status] || r.status))}</span>
        </header>
        <p class="rv-body" translate="no">${esc(r.text)}</p>
        ${r.email ? `<p class="sub">${L("Email (not shown on the website)")}: <a href="mailto:${esc(r.email)}" translate="no">${esc(r.email)}</a></p>` : ""}
        ${canEdit() ? `<label class="field rv-reply-in"><span>${L("Reply from Selam Village (optional, shown on the website)")}</span><textarea rows="2" maxlength="1000" data-reply>${esc(r.reply)}</textarea></label>`
          : r.reply ? `<div class="rv-reply-show"><b>${L("Reply from Selam Village")}</b><p translate="no">${esc(r.reply)}</p></div>` : ""}
        ${canEdit() ? `<div class="rv-acts">
          ${r.status !== "Published" ? `<button type="button" class="btn btn-small" data-st="Published">${L("Publish")}</button>` : ""}
          ${r.status !== "Hidden" ? `<button type="button" class="btn btn-ghost btn-small" data-st="Hidden">${L("Hide")}</button>` : ""}
          <button type="button" class="link" data-save-reply hidden>${L("Save reply")}</button>
        </div>` : ""}
      </article>`).join("") : `<p class="none">${L(filter === "New" ? "No reviews waiting." : "No reviews here.")}</p>`;
    $$("#reviewList [data-st]").forEach(b => b.addEventListener("click", () => save(b, { status: b.dataset.st })));
    $$("#reviewList [data-reply]").forEach(t => t.addEventListener("input", () => { t.closest(".rv-item").querySelector("[data-save-reply]").hidden = false; }));
    $$("#reviewList [data-save-reply]").forEach(b => b.addEventListener("click", () => save(b, {})));
  }

  async function save(btn, extra) {
    const card = btn.closest(".rv-item"), id = card.dataset.id;
    const r = reviews.find(x => x.id === id);
    const reply = card.querySelector("[data-reply]");
    const body = Object.assign({ id }, extra);
    if (reply && reply.value.trim() !== (r.reply || "")) body.reply = reply.value.trim();
    btn.disabled = true;
    try {
      reviews = (await A().api("setReview", body)).reviews;
      A().toast(L(extra.status === "Published" ? "Published: it is on the website now." : extra.status === "Hidden" ? "Hidden from the website." : "Reply saved."));
      badge();
      render();
    } catch (err) { A().toast(err.message, true); btn.disabled = false; }
  }

  $$("#reviewFilter button").forEach(b => b.addEventListener("click", () => {
    filter = b.dataset.st;
    $$("#reviewFilter button").forEach(x => x.classList.toggle("active", x === b));
    render();
  }));

  addEventListener("admin:start", () => {
    if (!A().can("manager reception")) return;
    load();
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) load(); }, 120000);
  });
  addEventListener("admin:view", e => {
    view = e.detail;
    if (view === "reviews") { if (reviews) render(); load(); }
  });
  addEventListener("admin:stop", () => { clearInterval(timer); reviews = null; view = ""; });
})();
