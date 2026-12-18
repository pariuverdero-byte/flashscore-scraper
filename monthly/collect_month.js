// Collects the ended month's published tickets and live-signal history for
// one site and writes output/monthly/<site>/report.json.
import fs from "node:fs";
import path from "node:path";
import { monthBounds, parseTicketPost, previousMonth, summarizeLive, summarizeTickets } from "./stats.js";

const SITE_KEY = process.env.MONTHLY_SITE_KEY || "pariuverde";
const SITES = {
  pariuverde: { language: "ro", url: "https://pariuverde.ro", host: "pariuverde.ro" },
  greenbettips: { language: "en", url: "https://greenbettips.com", host: "greenbettips.com" },
};
const site = SITES[SITE_KEY];
if (!site) throw new Error(`Unknown MONTHLY_SITE_KEY: ${SITE_KEY}`);

const month = (process.env.MONTHLY_MONTH || "").trim() || previousMonth();
const outputDir = path.join(process.env.MONTHLY_OUTPUT_ROOT || "output/monthly", SITE_KEY);
const auth = (user, pass) => user && pass ? { Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}` } : {};

async function getJson(url, headers = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: AbortSignal.timeout(30_000) });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} for ${url.split("?")[0]}`);
        error.status = response.status;
        if (response.status < 500) throw error;
        lastError = error;
      } else {
        return { body: await response.json(), headers: response.headers };
      }
    } catch (error) {
      if (error.status && error.status < 500) throw error;
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
  }
  throw lastError;
}

async function fetchTickets() {
  const { first, last } = monthBounds(month);
  // Tickets are usually published the morning of their date; widen the
  // window so the first and last days are not missed.
  const after = new Date(Date.parse(`${first}T00:00:00Z`) - 3 * 86400_000).toISOString();
  const before = new Date(Date.parse(`${last}T23:59:59Z`) + 3 * 86400_000).toISOString();
  const headers = auth(process.env.WP_USER, process.env.WP_APP_PASS);
  const context = headers.Authorization ? "edit" : "view";
  const posts = [];
  for (let page = 1; ; page += 1) {
    const params = new URLSearchParams({
      categories: "7,8", after, before, per_page: "100", page: String(page), context,
      status: "publish", _fields: "id,date,slug,categories,content",
    });
    if (context === "view") params.delete("status");
    const { body, headers: responseHeaders } = await getJson(`${site.url}/wp-json/wp/v2/posts?${params}`, headers);
    posts.push(...body);
    if (page >= Number(responseHeaders.get("x-wp-totalpages") || 1)) break;
  }
  return posts.map(parseTicketPost).filter(Boolean);
}

// The live signals are the same on both sites, so both videos report the
// pariuverde.ro history (the only site whose feed is logged). Only
// the month-summary endpoint counts each match + market once; without it the
// live slide is skipped rather than showing inflated interval counts.
async function fetchLive() {
  const headers = auth(process.env.LIVE_WP_USER, process.env.LIVE_WP_APP_PASS);
  if (!headers.Authorization) {
    console.warn("[MONTHLY] Live history credentials missing; live slide skipped.");
    return null;
  }
  try {
    const liveSite = process.env.MONTHLY_LIVE_SITE || "pariuverde.ro";
    const params = new URLSearchParams({ month, site: liveSite });
    const { body } = await getJson(`https://pariuverde.ro/wp-json/pv-live-calibration/v1/month-summary?${params}`, headers);
    console.log(`[MONTHLY] Live ${liveSite}: ${body.intervals} logged intervals, ${body.match_count} matches, ${body.summary?.episodes} unique signals.`);
    return body.summary;
  } catch (error) {
    console.warn(`[MONTHLY] month-summary endpoint unavailable (${error.message}); live slide skipped.`);
    return null;
  }
}

const tickets = await fetchTickets();
const summary = summarizeTickets(tickets, month);
const live = summarizeLive(await fetchLive());
const report = { status: "ready", site: SITE_KEY, language: site.language, siteUrl: site.url, month, generatedAt: new Date().toISOString(), ...summary, live };
if (!summary.ticketCount) {
  report.status = "skipped";
  report.reason = `No published tickets found for ${month}.`;
}
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, "report.json"), JSON.stringify(report, null, 2));
console.log(`[MONTHLY] ${SITE_KEY} ${month}: ${summary.ticketCount} tickets, ` +
  `${summary.overall.eventsWon}/${summary.overall.eventsWon + summary.overall.eventsLost} events won, ` +
  `singles ${summary.overall.singles.profit} u.i., live ${live ? `${live.won}/${live.decided}` : "n/a"}`);
