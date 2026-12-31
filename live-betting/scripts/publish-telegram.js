import fs from "node:fs/promises";

const feedFile = process.env.LIVE_FEED_FILE || "live-betting/data/live_feed.json";
const stateFile = process.env.LIVE_TELEGRAM_STATE_FILE || "live-betting/data/telegram_sent.json";
// "unlimited" removes the daily cap; otherwise a number (default 4).
const rawSignalLimit = String(process.env.LIVE_TELEGRAM_MAX_SIGNALS_PER_DAY || "4").trim().toLowerCase();
const maxSignalsPerDay = rawSignalLimit === "unlimited" ? Infinity : Math.max(0, Number(rawSignalLimit) || 0);
const localDay = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bucharest" }).format(new Date());
const targets = [
  { lang: "ro", token: process.env.TELEGRAM_PV_BOT_TOKEN, chatId: process.env.TELEGRAM_PV_CHAT_ID, site: "https://pariuverde.ro", telegram: "https://t.me/pariuverde" },
  { lang: "en", token: process.env.TELEGRAM_GBT_BOT_TOKEN, chatId: process.env.TELEGRAM_GBT_CHAT_ID, site: "https://greenbettips.com", telegram: "https://t.me/greenbettips_com" },
].filter(target => target.token && target.chatId);

const social = {
  ro: [
    ["YouTube", "https://www.youtube.com/@pontverde"],
    ["Instagram", "https://www.instagram.com/nick_verde_2025/"],
  ],
  en: [
    ["YouTube", "https://www.youtube.com/@GreenBetTips"],
    ["Instagram", "https://www.instagram.com/nick_verde_2025/"],
  ],
};

const feed = JSON.parse(await fs.readFile(feedFile, "utf8"));
let state = { sent: { ro: [], en: [] }, daily: {}, lastPromotion: { ro: 0, en: 0 }, promotionIndex: { ro: 0, en: 0 } };
try { state = { ...state, ...JSON.parse(await fs.readFile(stateFile, "utf8")) }; } catch {}
state.sent ||= { ro: [], en: [] }; state.daily ||= {}; state.lastPromotion ||= { ro: 0, en: 0 }; state.promotionIndex ||= { ro: 0, en: 0 };

function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// Transient network errors. Most happen before Telegram accepts the message;
// ECONNRESET can rarely follow a delivery, but an unsent signal would be
// retried by the next run anyway, so retrying here adds no extra risk.
const CONNECT_ERRORS = new Set(["ETIMEDOUT", "ENETUNREACH", "ECONNREFUSED", "ECONNRESET", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"]);
function isConnectError(error) {
  const cause = error?.cause;
  const codes = [cause?.code, ...(cause?.errors || []).map(item => item?.code)];
  return codes.some(code => CONNECT_ERRORS.has(code));
}

async function send(target, text, options = {}) {
  let response;
  for (let attempt = 1; ; attempt++) {
    try {
      response = await fetch(`https://api.telegram.org/bot${target.token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: target.chatId, text, parse_mode: "HTML", disable_web_page_preview: options.preview === false }),
      });
      break;
    } catch (error) {
      if (attempt >= 3 || !isConnectError(error)) throw error;
      console.warn(`[LIVE-TELEGRAM] ${target.lang}: connection failed (${error.cause?.code || error.message}), retry ${attempt}/2`);
      await new Promise(resolve => setTimeout(resolve, 3000 * attempt));
    }
  }
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(`${target.lang}: ${result.description || `HTTP ${response.status}`}`);
  return result.result.message_id;
}

const failures = [];
for (const target of targets) {
  try {
  state.sent[target.lang] ||= [];
  const today = localDay();
  if (state.daily[target.lang]?.date !== today) state.daily[target.lang] = { date: today, count: 0 };
  const sent = new Set(state.sent[target.lang]);
  let dailyCount = Number(state.daily[target.lang].count || 0);
  let dailyLimitReached = false;
  try {
  for (const match of feed.matches || []) {
    for (const signal of match.signals || []) {
      if (!signal.id || sent.has(signal.id)) continue;
      if (dailyCount >= maxSignalsPerDay) {
        dailyLimitReached = true;
        break;
      }
      const title = signal.title?.[target.lang] || "";
      const reason = signal.reason?.[target.lang] || "";
      const score = `${match.score?.home ?? 0}-${match.score?.away ?? 0}`;
      const minOdd = Number(signal.recommendedMinimumOdd || 0).toFixed(2);
      const line = signal.line ? ` ${signal.line}` : "";
      const labels = target.lang === "ro"
        ? { badge: "🔴 SEMNAL LIVE", minute: "Minutul", confidence: "Încredere", odd: "Cotă minimă recomandată", note: "Semnal informativ. Joacă responsabil." }
        : { badge: "🔴 LIVE BETTING SIGNAL", minute: "Minute", confidence: "Confidence", odd: "Recommended minimum odds", note: "Informational signal. Gamble responsibly." };
      const text = [
        `<b>${labels.badge}</b>`, "",
        `<b>${esc(match.home)} – ${esc(match.away)}</b> · ${esc(score)} · ${labels.minute} ${esc(match.minute)}'`,
        esc(match.competition || ""), "",
        `🎯 <b>${esc(title)}${esc(line)}</b>`,
        esc(reason), "",
        `📊 ${labels.confidence}: <b>${esc(signal.confidence)}/100</b>`,
        `💹 ${labels.odd}: <b>${esc(minOdd)}</b>`, "",
        `<i>${labels.note}</i>`,
      ].filter(Boolean).join("\n");
      await send(target, text);
      sent.add(signal.id);
      dailyCount += 1;
      console.log(`[LIVE-TELEGRAM] ${target.lang}: sent ${signal.id}`);
    }
    if (dailyLimitReached) break;
  }
  } finally {
    // Keep what was already delivered even if a later send fails, so the
    // next run does not post the same signals again.
    state.sent[target.lang] = [...sent].slice(-500);
    state.daily[target.lang] = { date: today, count: dailyCount };
  }
  if (dailyLimitReached) console.log(`[LIVE-TELEGRAM] ${target.lang}: daily signal limit reached (${maxSignalsPerDay})`);

  const now = Date.now();
  if (now - Number(state.lastPromotion[target.lang] || 0) >= 72 * 60 * 60 * 1000) {
    const links = social[target.lang];
    const index = Number(state.promotionIndex[target.lang] || 0) % links.length;
    const [network, url] = links[index];
    const text = target.lang === "ro"
      ? `📣 <b>Ne găsești și pe ${network}</b>\n\nUrmărește PariuVerde pentru analize, Cota 2 și Biletul Zilei:\n<a href="${url}">${url}</a>`
      : `📣 <b>Follow us on ${network}</b>\n\nFollow GreenBetTips for match analysis, the Daily Double and Bet of the Day:\n<a href="${url}">${url}</a>`;
    await send(target, text);
    state.lastPromotion[target.lang] = now;
    state.promotionIndex[target.lang] = index + 1;
    console.log(`[LIVE-TELEGRAM] ${target.lang}: promoted ${network}`);
  }
  } catch (error) {
    // One channel failing must not stop the other or lose saved state.
    console.error(`[LIVE-TELEGRAM] ${target.lang}: ${error.message}${error.cause?.code ? ` (${error.cause.code})` : ""}`);
    failures.push(target.lang);
  }
}

await fs.mkdir("live-betting/data", { recursive: true });
await fs.writeFile(stateFile, JSON.stringify(state, null, 2));
// Unsent signals stay pending in the saved state and go out on the next run
// (5 minutes later), so a single channel hiccup is only a warning.
for (const lang of failures) console.log(`::warning title=Telegram ${lang} not fully sent::pending signals will be retried on the next run`);
if (targets.length && failures.length === targets.length) process.exitCode = 1;
