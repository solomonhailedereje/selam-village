/* Admin page: Dishes (general manager and admin). Add a dish to the menu or change one, with its raw materials
   (what one serving takes from the stock). The dish is at once on the waiters' list and goes to the bar or the
   kitchen; every sale takes its raw materials off the shelf, and a low shelf sends a request to the store by itself.
   The manager sees no prices: for a dish that already has one, an empty price keeps it. Loaded before admin.js. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.SelamAdmin;
  const L = s => A().L(s), esc = s => A().esc(s);
  const role = () => (A().session() || {}).role;
  const fmt = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
  const CATS = { meat: "Meat", vegetarian: "Vegetarian", vegan: "Vegan (Fasting)", bar: "Bar & Coffee" };
  const STATIONS = { kitchen: "Kitchen", bar: "Bar", butcher: "Butcher counter", "butcher+kitchen": "Butcher, then kitchen (tibs)" };
  const CAT_STATION = { bar: "bar", meat: "kitchen", vegetarian: "kitchen", vegan: "kitchen" };
  let data = null, view = "", filter = "all", editing = null, lines = [];
  const uses = () => ["manager", "admin"].includes(role());
  const form = $("#dishForm");

  async function load() {
    try { data = await A().api("listDishes"); } catch (err) { $("#dishCards").innerHTML = `<p class="none error">${esc(err.message)}</p>`; return; }
    render();
  }
  const stockOf = id => data.stock.find(s => s.id === id);
  const low = s => s && s.lowAt !== "" && s.lowAt != null && s.inStock <= s.lowAt;
  const recipeText = r => r.map(l => { const s = stockOf(l.id); return `${fmt(l.qty)} ${s ? `${s.unit ? s.unit + " " : ""}${s.name}` : "?"}`; });

  function render() {
    if (!data) return;
    $("#dishCats").innerHTML = [["all", "All"]].concat(Object.entries(CATS)).map(([k, v]) =>
      `<button type="button" data-c="${k}"${k === filter ? ' class="active"' : ""}>${esc(L(v))} <span>${k === "all" ? data.dishes.length : data.dishes.filter(d => d.cat === k).length}</span></button>`).join("");
    $$("#dishCats button").forEach(b => b.addEventListener("click", () => { filter = b.dataset.c; render(); }));
    const q = $("#dishSearch").value.trim().toLowerCase();
    const list = data.dishes.filter(d => (filter === "all" || d.cat === filter) && (!q || `${d.en} ${d.am}`.toLowerCase().includes(q)));
    $("#dishCards").innerHTML = list.length ? list.map(d => {
      const lows = d.recipe.map(l => stockOf(l.id)).filter(low);
      return `<article class="card dish-card" data-id="${esc(d.id)}">
        <header><b translate="no">${esc(d.en || d.am)}</b>${d.am && d.en ? ` <span class="sub" translate="no">${esc(d.am)}</span>` : ""}
          <span class="pill st-${esc(d.station)}">${esc(L(STATIONS[d.station] || d.station))}</span></header>
        <p class="small">${d.recipe.length ? `${L("Raw materials")}: <span translate="no">${esc(recipeText(d.recipe).join(", "))}</span>` : `<span class="sub">${L("No raw materials: not counted in the stock")}</span>`}</p>
        ${lows.length ? `<p class="small warn-text">⚠ ${L("Low on the shelf")}: <span translate="no">${esc(lows.map(s => s.name).join(", "))}</span></p>` : ""}
        <footer><span class="sub small">${esc(L(CATS[d.cat]))}${d.byKg ? " · " + L("by the kilo") : ""}${d.show ? "" : " · " + L("not on the website")}${d.hasPrice ? "" : " · " + L("no price: waiters can't order it")}</span>
          <button type="button" class="btn btn-ghost btn-small" data-edit>${L("Change")}</button></footer>
      </article>`;
    }).join("") : `<p class="none">${L("No dishes match.")}</p>`;
    $$("#dishCards [data-edit]").forEach(b => b.addEventListener("click", () => open(data.dishes.find(d => d.id === b.closest("[data-id]").dataset.id))));
  }
  $("#dishSearch").addEventListener("input", render);

  function open(d) {
    editing = d || null;
    form.reset();
    $("#dishMsg").textContent = "";
    $("#dishTitle").textContent = L(d ? "Change the dish" : "New dish");
    const f = form.elements;
    f.cat.innerHTML = Object.entries(CATS).map(([k, v]) => `<option value="${k}">${esc(L(v))}</option>`).join("");
    f.station.innerHTML = Object.entries(STATIONS).map(([k, v]) => `<option value="${k}">${esc(L(v))}</option>`).join("");
    f.cat.value = d ? d.cat : filter !== "all" ? filter : "meat";
    f.station.value = d ? d.station : CAT_STATION[f.cat.value];
    f.en.value = d ? d.en : ""; f.am.value = d ? d.am : "";
    f.byKg.checked = !!(d && d.byKg); f.meat.value = d ? d.meat || "" : "";
    f.show.checked = d ? d.show : true; f.order.checked = !!(d && d.order);
    // The manager never sees prices: an existing price is kept when the field is left empty
    const seesPrice = role() !== "manager";
    f.price.value = d && seesPrice && d.price !== undefined ? d.price : "";
    f.price.required = !(d && d.hasPrice);
    f.price.placeholder = d && d.hasPrice && !seesPrice ? L("Leave empty to keep the price") : "";
    lines = d ? d.recipe.map(l => ({ id: l.id, qty: l.qty })) : [];
    paintKg(); renderLines();
    $("#dishModal").showModal();
    f.en.focus();
  }
  const paintKg = () => {
    $("#dishMeat").hidden = !form.elements.byKg.checked;
    $("#dishPriceLabel").textContent = L(form.elements.byKg.checked ? "Price per kg (ETB)" : "Price (ETB)");
  };
  form.elements.byKg.addEventListener("change", paintKg);
  form.elements.cat.addEventListener("change", () => { form.elements.station.value = CAT_STATION[form.elements.cat.value]; renderLines(); });
  form.elements.station.addEventListener("change", renderLines);

  // Raw materials: the stock items of the bar (bar dishes) or of the kitchen; or a new one
  function renderLines() {
    const store = form.elements.station.value === "bar" ? "bar" : "kitchen";
    const items = data.stock.filter(s => s.store === store).sort((a, b) => a.name.localeCompare(b.name));
    $("#dishLines").innerHTML = lines.length ? lines.map((l, i) => {
      const s = stockOf(l.id);
      return `<div class="recipe-line" data-i="${i}">
        <select data-k="id" aria-label="${esc(L("Raw material"))}"><option value="">${esc(L("Choose…"))}</option>
          ${items.concat(s && !items.includes(s) ? [s] : []).map(x => `<option value="${esc(x.id)}"${x.id === l.id ? " selected" : ""} translate="no">${esc(x.name)}${x.unit ? ` (${esc(x.unit)})` : ""}</option>`).join("")}
          <option value="new"${l.isNew ? " selected" : ""}>${esc(L("+ New raw material…"))}</option></select>
        ${l.isNew ? `<input data-k="newName" placeholder="${esc(L("Name, e.g. Injera"))}" value="${esc(l.newName || "")}" maxlength="80"><input data-k="unit" class="unit-in" placeholder="${esc(L("unit"))}" value="${esc(l.unit || "")}" maxlength="20">` : ""}
        <input data-k="qty" type="number" min="0" step="any" inputmode="decimal" class="qty-in" value="${esc(l.qty || "")}" aria-label="${esc(L("per serving"))}">
        <span class="sub small">${esc(l.isNew ? l.unit || "" : s ? s.unit : "")} ${L("per serving")}</span>
        <button type="button" class="icon" data-rm aria-label="${esc(L("Remove"))}">✕</button></div>`;
    }).join("") : `<p class="sub small">${L("No raw materials yet: the dish is not counted in the stock.")}</p>`;
    $$("#dishLines [data-k]").forEach(el => el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
      const l = lines[+el.closest("[data-i]").dataset.i];
      if (el.dataset.k === "id") { l.isNew = el.value === "new"; l.id = l.isNew ? "" : el.value; renderLines(); return; }
      l[el.dataset.k] = el.value;
    }));
    $$("#dishLines [data-rm]").forEach(b => b.addEventListener("click", () => { lines.splice(+b.closest("[data-i]").dataset.i, 1); renderLines(); }));
  }
  $("#dishAddLine").addEventListener("click", () => { lines.push({ id: "", qty: 1 }); renderLines(); });

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const f = form.elements, msg = $("#dishMsg");
    msg.textContent = "";
    if (!f.en.value.trim() && !f.am.value.trim()) { msg.textContent = L("Write the name of the dish."); f.en.focus(); return; }
    if (f.price.required && f.price.value === "") { msg.textContent = L("Write the price."); f.price.focus(); return; }
    const recipe = [];
    for (const l of lines) {
      if (!l.id && !(l.isNew && String(l.newName || "").trim())) { if (!l.isNew && !l.id) continue; msg.textContent = L("Write the name of the new raw material."); return; }
      if (!(+l.qty > 0)) { msg.textContent = L("Write how much one serving takes."); return; }
      recipe.push(l.isNew ? { newName: l.newName, unit: l.unit, qty: +l.qty } : { id: l.id, qty: +l.qty });
    }
    const btn = $("#dishSave");
    btn.disabled = true;
    try {
      data = await A().api("saveDish", { id: editing ? editing.id : "", cat: f.cat.value, station: f.station.value, en: f.en.value, am: f.am.value,
        price: f.price.value, byKg: f.byKg.checked, meat: f.meat.value, show: f.show.checked, order: f.order.checked, recipe });
      $("#dishModal").close();
      A().toast(L(editing ? "Saved." : "Added. The waiters can order it now."));
      render();
    } catch (err) { msg.textContent = err.message; }
    btn.disabled = false;
  });
  $("#newDishBtn").addEventListener("click", async () => { if (!data) await load(); if (data) open(null); });

  addEventListener("admin:start", () => { data = null; view = ""; });
  addEventListener("admin:view", e => { view = e.detail; if (view === "dishes" && uses()) load(); });
  addEventListener("admin:stop", () => { data = null; view = ""; });
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => setTimeout(() => { if (view === "dishes") render(); }, 0)));
})();
