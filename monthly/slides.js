// Builds the slide HTML and the narration for each slide of the monthly video.
const BRANDS = {
  ro: { name: "PariuVerde", display: "PARIUVERDE", split: 5, website: "WWW.PARIUVERDE.RO" },
  en: { name: "GreenBetTips", display: "GREENBETTIPS", split: 8, website: "WWW.GREENBETTIPS.COM" },
};

const TEXT = {
  ro: {
    report: "RAPORT LUNAR", results: "Rezultatele lunii",
    events: "EVENIMENTE CORECTE", eventsOf: "din", hitRate: "rată de reușită",
    cota2: "Bilet Cota 2", zi: "Biletul Zilei",
    tickets: "BILETE CÂȘTIGĂTOARE", won: "câștigate", lost: "pierdute", ticketsWord: "bilete",
    singles: "SIMULARE U.I. · SIMPLU", singlesSub: "1 u.i. pe fiecare eveniment publicat",
    accas: "SIMULARE U.I. · BILETE", accasSub: "1 u.i. pe fiecare bilet, la cota totală",
    staked: "Investit", returned: "Returnat", profit: "Profit", roi: "ROI", units: "u.i.",
    curve: "Evoluția profitului pe parcursul lunii",
    top: "CELE MAI MARI COTE CÂȘTIGATE", odd: "cota",
    live: "ZONA LIVE", liveSub: "Semnale live publicate pe site",
    signals: "semnale", decided: "decise", pending: "în așteptare / neconfirmate",
    markets: "Pe piețe",
    disclaimer: "Simulare matematică pe baza cotelor publicate. Rezultatele trecute nu garantează câștiguri viitoare.",
    outroTop: "MULȚUMIM CĂ NE URMĂREȘTI", outroMid: "Ponturi zilnice gratuite și semnale live",
    responsible: "Joacă responsabil · 18+",
  },
  en: {
    report: "MONTHLY REPORT", results: "Results of the month",
    events: "CORRECT PICKS", eventsOf: "of", hitRate: "strike rate",
    cota2: "Odds 2 Ticket", zi: "Bet of the Day",
    tickets: "WINNING TICKETS", won: "won", lost: "lost", ticketsWord: "tickets",
    singles: "UNITS SIMULATION · SINGLES", singlesSub: "1 unit on every published pick",
    accas: "UNITS SIMULATION · TICKETS", accasSub: "1 unit on every ticket at its total odds",
    staked: "Invested", returned: "Returned", profit: "Profit", roi: "ROI", units: "units",
    curve: "Profit over the month",
    top: "BIGGEST WINNING ODDS", odd: "odds",
    live: "LIVE ZONE", liveSub: "Live signals published on the site",
    signals: "signals", decided: "settled", pending: "pending / unconfirmed",
    markets: "By market",
    disclaimer: "Mathematical simulation based on published odds. Past results do not guarantee future profit.",
    outroTop: "THANKS FOR WATCHING", outroMid: "Free daily tips and live signals",
    responsible: "Bet responsibly · 18+",
  },
};

const LIVE_MARKETS = {
  ro: { goal_after_signal: "Gol până la final", match_goals_over: "Peste 1.5 goluri", match_corners_over: "Cornere peste",
    home_next_goal: "Gazdele dau următorul gol", away_next_goal: "Oaspeții dau următorul gol", unclassified: "Alte semnale" },
  en: { goal_after_signal: "Goal until full time", match_goals_over: "Over 1.5 goals", match_corners_over: "Corners over",
    home_next_goal: "Home scores next", away_next_goal: "Away scores next", unclassified: "Other signals" },
};

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

function monthName(month, language) {
  const [year, index] = month.split("-").map(Number);
  const name = new Intl.DateTimeFormat(language === "ro" ? "ro-RO" : "en-US", { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, index - 1, 15)));
  return { name, year, label: `${name} ${year}` };
}

function number(value, language, digits = 2) {
  return new Intl.NumberFormat(language === "ro" ? "ro-RO" : "en-US", {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value);
}

const signed = (value, language) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${number(Math.abs(value), language)}`;
const spokenSigned = (value, language) => {
  const abs = number(Math.abs(value), language);
  if (value === 0) return language === "ro" ? "zero" : "zero";
  return language === "ro" ? `${value > 0 ? "plus" : "minus"} ${abs}` : `${value > 0 ? "plus" : "minus"} ${abs}`;
};
const pct = (value, language) => `${number(value, language, 1)}%`;
const spokenPct = (value, language) => language === "ro" ? `${number(value, language, 1)} la sută` : `${number(value, language, 1)} percent`;

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden}
body{font-family:"DejaVu Sans","Liberation Sans",Arial,sans-serif;color:#fff;
  background:radial-gradient(circle at 20% 0%,#1d6b45 0%,rgba(29,107,69,0) 55%),
  radial-gradient(circle at 100% 100%,#0f4c35 0%,rgba(15,76,53,0) 50%),linear-gradient(160deg,#062016,#0a2b1e 50%,#04140d);
  display:flex;flex-direction:column;padding:110px 80px 90px}
.brand{font-size:34px;font-weight:700;letter-spacing:6px;color:#7ee2a8}
.brand span{color:#fff}
.kicker{margin-top:70px;font-size:40px;font-weight:700;letter-spacing:3px;color:#b9f5d0}
.sub{margin-top:14px;font-size:32px;color:#cde7da}
.main{flex:1;display:flex;flex-direction:column;justify-content:center;gap:44px}
.hero{font-size:230px;font-weight:700;line-height:1;letter-spacing:-6px}
.hero small{font-size:90px;color:#9fd8b9;letter-spacing:0}
.pill{display:inline-block;padding:16px 34px;border-radius:999px;background:#18b26b;font-size:44px;font-weight:700;color:#04140d}
.card{background:rgba(255,255,255,.07);border:2px solid rgba(126,226,168,.25);border-radius:34px;padding:40px 44px}
.row{display:flex;justify-content:space-between;align-items:baseline;font-size:42px;padding:14px 0}
.row b{font-size:52px}
.row+.row{border-top:1px solid rgba(255,255,255,.12)}
.bar{height:26px;border-radius:13px;background:rgba(255,255,255,.12);overflow:hidden;margin-top:16px}
.bar i{display:block;height:100%;background:linear-gradient(90deg,#18b26b,#7ee2a8);border-radius:13px}
.label{font-size:38px;font-weight:700}
.muted{color:#a9c9b9;font-size:32px}
.pos{color:#5df2a0}.neg{color:#ff7a7a}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:28px}
.stat{background:rgba(255,255,255,.07);border-radius:30px;padding:34px 30px}
.stat .v{font-size:76px;font-weight:700;margin-top:10px}
.stat .k{font-size:30px;color:#a9c9b9;letter-spacing:2px;text-transform:uppercase}
.foot{font-size:26px;color:#8fb3a1;line-height:1.4}
.title{font-size:120px;font-weight:700;line-height:1.05}
.month{font-size:86px;font-weight:700;color:#7ee2a8;text-transform:uppercase}
svg text{font-family:"DejaVu Sans",Arial,sans-serif}
`;

function page(language, body, footer = "") {
  const brand = BRANDS[language];
  return `<!DOCTYPE html><html lang="${language}"><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<div class="brand">${escapeHtml(brand.display.slice(0, brand.split))}<span>${escapeHtml(brand.display.slice(brand.split))}</span></div>
${body}
${footer ? `<div class="foot">${escapeHtml(footer)}</div>` : ""}
</body></html>`;
}

function curveSvg(curve, language) {
  const width = 920, height = 520, pad = 60;
  const values = curve.map(point => point.profit);
  const min = Math.min(0, ...values), max = Math.max(0, ...values);
  const span = max - min || 1;
  const x = index => pad + (index / Math.max(1, curve.length - 1)) * (width - pad * 2);
  const y = value => pad + (1 - (value - min) / span) * (height - pad * 2);
  const line = curve.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(point.profit).toFixed(1)}`).join(" ");
  const area = `${line} L${x(curve.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const last = values.at(-1) ?? 0;
  const color = last >= 0 ? "#5df2a0" : "#ff7a7a";
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
<line x1="${pad}" x2="${width - pad}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(255,255,255,.35)" stroke-dasharray="8 8" stroke-width="2"/>
<path d="${area}" fill="url(#g)"/><path d="${line}" fill="none" stroke="${color}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
<circle cx="${x(curve.length - 1)}" cy="${y(last)}" r="13" fill="${color}"/>
<text x="${pad}" y="${height - 12}" fill="#a9c9b9" font-size="26">1</text>
<text x="${width - pad}" y="${height - 12}" fill="#a9c9b9" font-size="26" text-anchor="end">${curve.length}</text>
<text x="${pad}" y="34" fill="#a9c9b9" font-size="26">${escapeHtml(signed(max, language))}</text>
<text x="${pad}" y="${y(min) + 40 > height - 40 ? height - 50 : y(min) + 40}" fill="#a9c9b9" font-size="26">${min < 0 ? escapeHtml(signed(min, language)) : ""}</text>
</svg>`;
}

export function buildSlides(report) {
  const language = report.language === "en" ? "en" : "ro";
  const t = TEXT[language];
  const brand = BRANDS[language];
  const { label, name, year } = monthName(report.month, language);
  const o = report.overall;
  const types = [["cota-2", t.cota2], ["biletul-zilei", t.zi]].filter(([key]) => report.byType[key].tickets > 0);
  const decided = o.eventsWon + o.eventsLost;
  const slides = [];

  slides.push({
    id: "intro",
    html: page(language, `<div class="main"><div class="kicker">${t.report}</div>
      <div class="title">${escapeHtml(t.results)}</div><div class="month">${escapeHtml(label)}</div>
      <div><span class="pill">${o.eventsWon}/${decided} · ${pct(o.eventHitRate, language)}</span></div></div>`),
    narration: language === "ro"
      ? `Raportul lunar ${brand.name} pentru ${name} ${year}. Hai să vedem cum au ieșit ponturile publicate luna trecută.`
      : `The ${brand.name} monthly report for ${name} ${year}. Let's see how last month's published picks performed.`,
  });

  const typeBars = types.map(([key, title]) => {
    const bucket = report.byType[key];
    const done = bucket.eventsWon + bucket.eventsLost;
    return `<div class="card"><div class="row"><span class="label">${escapeHtml(title)}</span><b>${bucket.eventsWon}/${done}</b></div>
      <div class="bar"><i style="width:${bucket.eventHitRate}%"></i></div><div class="muted" style="margin-top:12px">${pct(bucket.eventHitRate, language)} ${t.hitRate}</div></div>`;
  }).join("");
  slides.push({
    id: "events",
    html: page(language, `<div class="kicker">${t.events}</div><div class="main">
      <div class="hero">${o.eventsWon}<small> ${t.eventsOf} ${decided}</small></div>
      <div><span class="pill">${pct(o.eventHitRate, language)} ${t.hitRate}</span></div>${typeBars}</div>`),
    narration: language === "ro"
      ? `În ${name} am publicat ${o.tickets} bilete cu ${decided} evenimente decise. ${o.eventsWon} dintre ele au fost corecte, adică o rată de reușită de ${spokenPct(o.eventHitRate, language)}.` +
        types.map(([key, title]) => ` La ${title}, ${report.byType[key].eventsWon} din ${report.byType[key].eventsWon + report.byType[key].eventsLost}.`).join("")
      : `In ${name} we published ${o.tickets} tickets with ${decided} settled picks. ${o.eventsWon} of them were correct, a strike rate of ${spokenPct(o.eventHitRate, language)}.` +
        types.map(([key, title]) => ` ${title}: ${report.byType[key].eventsWon} of ${report.byType[key].eventsWon + report.byType[key].eventsLost}.`).join(""),
  });

  const ticketRows = types.map(([key, title]) => {
    const bucket = report.byType[key];
    return `<div class="card"><div class="label">${escapeHtml(title)}</div>
      <div class="row"><span>${t.won}</span><b class="pos">${bucket.ticketsWon}</b></div>
      <div class="row"><span>${t.lost}</span><b class="neg">${bucket.ticketsLost}</b></div>
      <div class="bar"><i style="width:${bucket.ticketHitRate}%"></i></div></div>`;
  }).join("");
  slides.push({
    id: "tickets",
    html: page(language, `<div class="kicker">${t.tickets}</div><div class="main">
      <div class="hero">${o.ticketsWon}<small> / ${o.ticketsWon + o.ticketsLost}</small></div>${ticketRows}</div>`),
    narration: language === "ro"
      ? `La nivel de bilet, ${o.ticketsWon} din ${o.ticketsWon + o.ticketsLost} bilete au intrat complet.` +
        types.map(([key, title]) => ` ${title}: ${report.byType[key].ticketsWon} câștigate și ${report.byType[key].ticketsLost} pierdute.`).join("")
      : `At ticket level, ${o.ticketsWon} of ${o.ticketsWon + o.ticketsLost} tickets landed in full.` +
        types.map(([key, title]) => ` ${title}: ${report.byType[key].ticketsWon} won and ${report.byType[key].ticketsLost} lost.`).join(""),
  });

  const s = o.singles;
  const statGrid = sim => `<div class="grid">
    <div class="stat"><div class="k">${t.staked}</div><div class="v">${number(sim.staked, language, 0)}</div><div class="muted">${t.units}</div></div>
    <div class="stat"><div class="k">${t.returned}</div><div class="v">${number(sim.returned, language)}</div><div class="muted">${t.units}</div></div>
    <div class="stat"><div class="k">${t.profit}</div><div class="v ${sim.profit >= 0 ? "pos" : "neg"}">${signed(sim.profit, language)}</div><div class="muted">${t.units}</div></div>
    <div class="stat"><div class="k">${t.roi}</div><div class="v ${sim.roi >= 0 ? "pos" : "neg"}">${sim.roi > 0 ? "+" : ""}${pct(sim.roi, language)}</div></div></div>`;
  slides.push({
    id: "singles",
    html: page(language, `<div class="kicker">${t.singles}</div><div class="sub">${t.singlesSub}</div><div class="main">
      ${statGrid(s)}<div class="card"><div class="muted" style="margin-bottom:10px">${t.curve}</div>${curveSvg(report.curve, language)}</div></div>`, t.disclaimer),
    narration: language === "ro"
      ? `Acum simularea matematică. Dacă ai fi pus câte o unitate investită pe fiecare eveniment, ai fi investit ${number(s.staked, language, 0)} unități și ai fi primit înapoi ${number(s.returned, language)}. Rezultatul este ${spokenSigned(s.profit, language)} unități, un randament de ${spokenPct(s.roi, language)}.`
      : `Now the maths. With one unit on every pick, you would have invested ${number(s.staked, language, 0)} units and got back ${number(s.returned, language)}. That is ${spokenSigned(s.profit, language)} units, a return of ${spokenPct(s.roi, language)}.`,
  });

  const accaCards = types.map(([key, title]) => {
    const sim = report.byType[key].accumulators;
    return `<div class="card"><div class="label">${escapeHtml(title)}</div>
      <div class="row"><span>${t.staked}</span><b>${number(sim.staked, language, 0)} ${t.units}</b></div>
      <div class="row"><span>${t.returned}</span><b>${number(sim.returned, language)} ${t.units}</b></div>
      <div class="row"><span>${t.profit}</span><b class="${sim.profit >= 0 ? "pos" : "neg"}">${signed(sim.profit, language)} (${sim.roi > 0 ? "+" : ""}${pct(sim.roi, language)})</b></div></div>`;
  }).join("");
  slides.push({
    id: "accumulators",
    html: page(language, `<div class="kicker">${t.accas}</div><div class="sub">${t.accasSub}</div><div class="main">${accaCards}</div>`, t.disclaimer),
    narration: (language === "ro"
      ? "Și dacă ai fi jucat biletele așa cum le-am publicat, câte o unitate pe bilet, la cota totală:"
      : "And if you had played the tickets exactly as published, one unit per ticket at the total odds:") +
      types.map(([key, title]) => {
        const sim = report.byType[key].accumulators;
        return language === "ro"
          ? ` la ${title}, ${number(sim.staked, language, 0)} unități investite și ${spokenSigned(sim.profit, language)} unități profit.`
          : ` ${title}, ${number(sim.staked, language, 0)} units invested and ${spokenSigned(sim.profit, language)} units profit.`;
      }).join(""),
  });

  if (report.topWins?.length) {
    const rows = report.topWins.map(win => `<div class="card"><div class="row"><span class="label" style="max-width:700px">${escapeHtml(win.teams)}</span><b class="pos">${number(win.odd, language)}</b></div>
      <div class="muted">${escapeHtml(win.pick)} · ${escapeHtml(win.date.split("-").reverse().join("."))}</div></div>`).join("");
    const best = report.topWins[0];
    slides.push({
      id: "top",
      html: page(language, `<div class="kicker">${t.top}</div><div class="main">${rows}</div>`),
      narration: language === "ro"
        ? `Cea mai mare cotă câștigată a lunii a fost ${number(best.odd, language)}, la ${best.teams}.`
        : `The biggest winning odds of the month were ${number(best.odd, language)}, on ${best.teams}.`,
    });
  }

  const live = report.live;
  if (live && live.decided > 0) {
    const labels = LIVE_MARKETS[language];
    const marketRows = live.markets.map(item => `<div><div class="row"><span>${escapeHtml(labels[item.market] || item.market)}</span><b>${item.won}/${item.won + item.lost}</b></div>
      <div class="bar"><i style="width:${item.rate}%"></i></div></div>`).join("");
    slides.push({
      id: "live",
      html: page(language, `<div class="kicker">${t.live}</div><div class="sub">${t.liveSub}</div><div class="main">
        <div class="grid"><div class="stat"><div class="k">${t.signals}</div><div class="v">${live.signals}</div></div>
        <div class="stat"><div class="k">${t.hitRate}</div><div class="v pos">${pct(live.hitRate, language)}</div></div>
        <div class="stat"><div class="k">${t.won}</div><div class="v pos">${live.won}</div></div>
        <div class="stat"><div class="k">${t.lost}</div><div class="v neg">${live.lost}</div></div></div>
        ${marketRows ? `<div class="card"><div class="muted" style="margin-bottom:8px">${t.markets}</div>${marketRows}</div>` : ""}
        <div class="muted">${live.signals - live.decided} ${t.pending}</div></div>`),
      narration: language === "ro"
        ? `În zona live am publicat ${live.signals} semnale. Dintre cele ${live.decided} decise, ${live.won} au fost câștigătoare și ${live.lost} pierdute, o rată de ${spokenPct(live.hitRate, language)}.`
        : `In the live zone we published ${live.signals} signals. Of the ${live.decided} settled, ${live.won} won and ${live.lost} lost, a strike rate of ${spokenPct(live.hitRate, language)}.`,
    });
  }

  slides.push({
    id: "outro",
    html: page(language, `<div class="main"><div class="kicker">${t.outroTop}</div><div class="title" style="font-size:62px;white-space:nowrap">${escapeHtml(brand.website)}</div>
      <div class="sub" style="font-size:44px">${t.outroMid}</div><div><span class="pill">${t.responsible}</span></div></div>`),
    narration: language === "ro"
      ? `Ponturile zilnice și semnalele live le găsești gratuit pe pariuverde.ro. Joacă responsabil, doar peste 18 ani. Ne vedem luna viitoare!`
      : `Find free daily tips and live signals on greenbettips.com. Bet responsibly, 18 plus only. See you next month!`,
  });

  return slides;
}

export function videoMetadata(report) {
  const language = report.language === "en" ? "en" : "ro";
  const brand = BRANDS[language];
  const { label } = monthName(report.month, language);
  const capital = label.charAt(0).toUpperCase() + label.slice(1);
  const o = report.overall;
  const decided = o.eventsWon + o.eventsLost;
  const title = language === "ro"
    ? `Rezultate ${capital}: ${o.eventsWon}/${decided} ponturi corecte | ${brand.name} #Shorts`
    : `${capital} results: ${o.eventsWon}/${decided} winning picks | ${brand.name} #Shorts`;
  const hashtags = language === "ro"
    ? ["pariuri", "ponturi", "fotbal", "pariuverde", "Shorts"]
    : ["bettingtips", "football", "predictions", "greenbettips", "Shorts"];
  const description = language === "ro"
    ? `Raportul lunar ${brand.name} pentru ${label}: ${o.eventsWon} din ${decided} evenimente corecte (${o.eventHitRate}%), simulare în unități investite (u.i.) și rezultatele zonei live.\n\nPonturi zilnice: ${report.siteUrl}\n\n${TEXT.ro.disclaimer} Joacă responsabil, 18+.\n\n${hashtags.map(tag => `#${tag}`).join(" ")}`
    : `${brand.name} monthly report for ${label}: ${o.eventsWon} of ${decided} picks correct (${o.eventHitRate}%), a units simulation and the live zone results.\n\nDaily tips: ${report.siteUrl}\n\n${TEXT.en.disclaimer} Bet responsibly, 18+.\n\n${hashtags.map(tag => `#${tag}`).join(" ")}`;
  return { title: title.slice(0, 100), description, tags: hashtags, brand };
}
