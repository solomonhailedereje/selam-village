/* Selam Village admin: small charts for the money pages (finance, reports, the monthly report).
   Every chart is returned as HTML (inline SVG with its colours written in), so it also prints and works in the
   printed monthly report. Hover a bar or a slice for its exact number; the numbers are also in the table below each chart.
   Colours: one fixed order for categories (checked for colour blindness); income blue, costs orange;
   profit above zero blue, loss below zero red. Never two scales on one chart. */
(function () {
  "use strict";
  const C = { series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"], other: "#a3a3a3",
    income: "#257de0", costs: "#f47230", pos: "#2370cd", neg: "#ec4647", grid: "#e7e7e7", base: "#c2c2c2", ink: "#191919", ink2: "#666666", band: "#c3dbf6" };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = n => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const short = n => { const a = Math.abs(n); return (n < 0 ? "−" : "") + (a >= 1e6 ? +(a / 1e6).toFixed(1) + "M" : a >= 1e4 ? Math.round(a / 1e3) + "k" : a >= 1e3 ? +(a / 1e3).toFixed(1) + "k" : num(a)); };
  const money = (n, unit) => (unit === "%" ? `${num(n)}%` : `${n < 0 ? "−" : ""}${unit || "ETB"} ${num(Math.abs(n))}`);
  const tip = t => `data-sc-tip="${esc(t)}"`;
  const legend = items => `<div class="sc-legend">${items.map(([name, color]) => `<span><i style="background:${color}"></i>${esc(name)}</span>`).join("")}</div>`;
  // a bar with a 4px round top (or bottom, for values below zero), standing on the baseline
  const bar = (x, y0, y1, w, color, t) => {
    const top = Math.min(y0, y1), h = Math.abs(y1 - y0); if (h < 0.5) return "";
    const r = Math.min(4, w / 2, h), up = y1 < y0;
    const d = up ? `M${x},${y0} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${y0} Z`
      : `M${x},${y0} V${top + h - r} Q${x},${top + h} ${x + r},${top + h} H${x + w - r} Q${x + w},${top + h} ${x + w},${top + h - r} V${y0} Z`;
    return `<path d="${d}" fill="${color}" ${tip(t)}/>`;
  };

  /* Bars over time, one or two series side by side (e.g. income and costs per month). */
  function columns({ labels, series, unit, height = 230, title }) {
    const W = 640, H = height, L = 50, R = 8, T = 12, B = 28, pw = W - L - R, ph = H - T - B;
    const all = series.flatMap(s => s.values.map(v => +v || 0));
    const lo = Math.min(0, ...all), hi = Math.max(0, ...all);
    // round steps (1, 2, 2.5, 5 × 10ⁿ); the axis covers zero and every value
    const raw = (hi - lo) / 4 || 1, p10 = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * p10).find(x => x >= raw);
    const max = Math.ceil(hi / step) * step || (lo < 0 ? 0 : step), min = Math.floor(lo / step) * step;
    const y = v => T + ph - ((v - min) / (max - min)) * ph;
    const band = pw / Math.max(1, labels.length), gap = Math.max(2, band * 0.22), bw = Math.max(2, (band - gap) / series.length - 2);
    let g = "";
    for (let v = min; v <= max + step / 2; v += step) { const yy = Math.round(y(v)) + 0.5; g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="${C.grid}"/><text x="${L - 6}" y="${yy + 4}" text-anchor="end" font-size="11" fill="${C.ink2}">${short(Math.round(v))}</text>`; }
    const every = Math.ceil(labels.length / 12);
    labels.forEach((lab, i) => {
      const x0 = L + i * band + gap / 2;
      series.forEach((s, k) => { const v = +s.values[i] || 0; g += bar(x0 + k * (bw + 2), y(0), y(v), bw, s.colorOf ? s.colorOf(v) : s.color, `${lab} · ${s.name}: ${money(v, unit)}`); });
      if (i % every === 0) g += `<text x="${L + i * band + band / 2}" y="${H - 9}" text-anchor="middle" font-size="11" fill="${C.ink2}">${esc(lab)}</text>`;
    });
    g += `<line x1="${L}" x2="${W - R}" y1="${Math.round(y(0)) + 0.5}" y2="${Math.round(y(0)) + 0.5}" stroke="${C.base}"/>`;
    return `<figure class="sc">${title ? `<figcaption>${esc(title)}</figcaption>` : ""}${series.length > 1 ? legend(series.map(s => [s.name, s.color])) : ""}
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title || series.map(s => s.name).join(", "))}">${g}</svg></figure>`;
  }

  /* Profit (or any value that can be below zero) per period: blue above zero, red below. */
  function posneg({ labels, values, unit, title, posName, negName }) {
    return columns({ labels, unit, title, series: [{ name: title || "", values, colorOf: v => (v < 0 ? C.neg : C.pos) }] })
      .replace("</figure>", `${legend([[posName || "Profit", C.pos], [negName || "Loss", C.neg]])}</figure>`);
  }

  /* Shares of a whole (where the money comes from / goes): a ring with a legend that names each part, its amount and share.
     More than 7 parts: the smallest are added up as "Other". */
  function donut({ parts, unit, title, center, otherName, empty }) {
    let p = parts.map(([name, v]) => [name, Math.max(0, +v || 0)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    if (!p.length) return `<figure class="sc">${title ? `<figcaption>${esc(title)}</figcaption>` : ""}<p class="none">${esc(empty || "Nothing recorded this month.")}</p></figure>`;
    if (p.length > 7) p = p.slice(0, 6).concat([[otherName || "Other", p.slice(6).reduce((n, x) => n + x[1], 0)]]);
    const total = p.reduce((n, x) => n + x[1], 0), R = 80, r = 50, cx = 90, cy = 90;
    const color = i => (p[i][0] === (otherName || "Other") && i === p.length - 1 && parts.length > 7 ? C.other : C.series[i]);
    let a = -Math.PI / 2, g = "";
    p.forEach(([name, v], i) => {
      const da = (v / total) * Math.PI * 2, a2 = a + da;
      if (p.length === 1) g += `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="${color(i)}" stroke-width="${R - r}" ${tip(`${name}: ${money(v, unit)} · 100%`)}/>`;
      else {
        const pt = (rad, ang) => `${cx + rad * Math.cos(ang)},${cy + rad * Math.sin(ang)}`, big = da > Math.PI ? 1 : 0;
        g += `<path d="M${pt(R, a)} A${R},${R} 0 ${big} 1 ${pt(R, a2)} L${pt(r, a2)} A${r},${r} 0 ${big} 0 ${pt(r, a)} Z" fill="${color(i)}" stroke="#fff" stroke-width="2" ${tip(`${name}: ${money(v, unit)} · ${Math.round((v / total) * 100)}%`)}/>`;
      }
      a = a2;
    });
    g += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="15" font-weight="700" fill="${C.ink}">${short(total)}</text><text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="10" fill="${C.ink2}">${esc(center || unit || "ETB")}</text>`;
    return `<figure class="sc sc-donut">${title ? `<figcaption>${esc(title)}</figcaption>` : ""}<div class="sc-donut-row"><svg viewBox="0 0 180 180" role="img" aria-label="${esc(title || "")}">${g}</svg>
      <ul class="sc-keys">${p.map(([name, v], i) => `<li><i style="background:${color(i)}"></i><span>${esc(name)}</span><b>${money(v, unit)}</b><small>${Math.round((v / total) * 100)}%</small></li>`).join("")}</ul></div></figure>`;
  }

  /* A ranked list as bars, longest first (dish profit, missing stock, bills). Values below zero are red and go left. */
  function ranked({ rows, unit, title, limit = 10, color, empty }) {
    const list = rows.filter(r => +r.value).slice(0, limit);
    if (!list.length) return `<figure class="sc">${title ? `<figcaption>${esc(title)}</figcaption>` : ""}<p class="none">${esc(empty || "Nothing this month.")}</p></figure>`;
    const neg = list.some(r => r.value < 0), max = Math.max(...list.map(r => Math.abs(r.value)));
    return `<figure class="sc sc-ranked">${title ? `<figcaption>${esc(title)}</figcaption>` : ""}${list.map(r => {
      const w = Math.max(1.5, (Math.abs(r.value) / max) * (neg ? 50 : 100)), c = r.value < 0 ? C.neg : r.color || color || C.series[0];
      const pos = neg ? (r.value < 0 ? `right:50%` : `left:50%`) : `left:0`;
      return `<div class="sc-row" ${tip(`${r.label}: ${money(r.value, unit)}${r.note ? " · " + r.note : ""}`)}><div class="sc-row-t"><span translate="no">${esc(r.label)}</span><b>${money(r.value, unit)}</b></div>
        <div class="sc-track${neg ? " mid" : ""}"><i style="${pos};width:${w}%;background:${c}"></i></div>${r.note ? `<small>${esc(r.note)}</small>` : ""}</div>`;
    }).join("")}</figure>`;
  }

  /* A share with a target zone (food cost, staff cost, rent, margin): the shaded band is the healthy range. */
  function target({ label, value, lo, hi, max = 60, hint, good = "in" }) {
    const v = value == null ? null : +value, x = n => Math.max(0, Math.min(100, (n / max) * 100));
    const ok = v == null ? null : good === "above" ? v >= lo : v >= lo && v <= hi;
    return `<div class="sc-target ${ok == null ? "" : ok ? "is-ok" : "is-off"}" ${tip(`${label}: ${v == null ? "–" : v + "%"} · ${hint || ""}`)}>
      <div class="sc-row-t"><span>${esc(label)}</span><b>${v == null ? "–" : v + "%"} ${ok == null ? "" : ok ? "✓" : "⚠"}</b></div>
      <div class="sc-track"><span class="sc-band" style="left:${x(lo)}%;width:${x(Math.min(hi, max)) - x(lo)}%;background:${C.band}"></span>${v == null ? "" : `<i class="sc-mark" style="left:calc(${x(Math.max(0, v))}% - 2px);background:${ok ? C.pos : C.neg}"></i>`}</div>
      ${hint ? `<small>${esc(hint)}</small>` : ""}</div>`;
  }

  // One tooltip for every chart: hover (or tap) a bar, a slice or a row
  let tipEl = null;
  const show = (t, x, y) => {
    if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "sc-tip"; document.body.appendChild(tipEl); }
    tipEl.textContent = t; tipEl.hidden = false;
    const w = tipEl.offsetWidth; tipEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, x - w / 2)) + "px"; tipEl.style.top = Math.max(6, y - tipEl.offsetHeight - 12) + "px";
  };
  document.addEventListener("pointerover", e => { const t = e.target.closest && e.target.closest("[data-sc-tip]"); if (t) show(t.dataset.scTip, e.clientX, e.clientY); });
  document.addEventListener("pointermove", e => { const t = e.target.closest && e.target.closest("[data-sc-tip]"); if (t && tipEl && !tipEl.hidden) show(t.dataset.scTip, e.clientX, e.clientY); });
  document.addEventListener("pointerout", e => { if (tipEl && e.target.closest && e.target.closest("[data-sc-tip]")) tipEl.hidden = true; });
  addEventListener("scroll", () => { if (tipEl) tipEl.hidden = true; }, { passive: true });

  window.SelamCharts = { columns, posneg, donut, ranked, target, colors: C };
})();
