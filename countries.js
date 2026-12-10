/* The list of countries for "Nationality" (room booking on the website, and the reservation form on the admin page).
   Ethiopia is first and chosen by default; the rest follow in alphabetical order. The names come from the browser
   (in English or Amharic, the language of the page), and the value saved is always the English name,
   so the Google Sheet stays in one language. Usage: Countries.fill(selectElement, "en" | "am"). */
(() => {
  const CODES = ("AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW XK").split(" ");
  const FIRST = "ET";
  const shown = lang => {
    try { const d = new Intl.DisplayNames([lang === "am" ? "am" : "en"], { type: "region" }); return c => d.of(c) || c; }
    catch (_) { return null; }
  };
  const english = shown("en");
  const nameOf = c => (c === "XK" ? "Kosovo" : english ? english(c) : c);

  function fill(sel, lang) {
    if (!sel) return;
    const show = shown(lang) || english;
    if (!show) return; // a very old browser: the field stays as it was
    const keep = sel.dataset.filled ? sel.value : "";
    const opts = CODES.filter(c => c !== FIRST).map(c => ({ v: nameOf(c), t: c === "XK" && lang !== "am" ? "Kosovo" : show(c) }))
      .sort((a, b) => a.t.localeCompare(b.t, lang === "am" ? "am" : "en"));
    sel.innerHTML = "";
    const first = new Option(show(FIRST), nameOf(FIRST), true, true); // Ethiopia: default (also after the form is reset)
    sel.add(first);
    const sep = new Option("──────────", ""); sep.disabled = true; sel.add(sep);
    opts.forEach(o => sel.add(new Option(o.t, o.v)));
    sel.value = keep || nameOf(FIRST);
    sel.dataset.filled = "1";
  }
  // a saved value that is not in the list (older bookings written by hand, e.g. "Ethiopian"): kept as it was
  function choose(sel, value) {
    if (!sel || !value) return;
    if (![...sel.options].some(o => o.value === value)) sel.add(new Option(value, value));
    sel.value = value;
  }
  window.Countries = { fill, choose, DEFAULT: nameOf(FIRST) };
})();
