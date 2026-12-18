// Pure helpers for the monthly results video: parse published ticket posts,
// count settled events and simulate staking in invested units (u.i.).
import * as cheerio from "cheerio";

export const TICKET_TYPES = { 7: "cota-2", 8: "biletul-zilei" };

const round = (value, digits = 2) => Number(value.toFixed(digits));

export function previousMonth(now = new Date()) {
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit" })
    .format(now).slice(0, 7);
  const [year, month] = local.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

export function monthBounds(month) {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) throw new Error(`Invalid month: ${month}`);
  const [year, index] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return { year, index, days, first: `${month}-01`, last: `${month}-${String(days).padStart(2, "0")}` };
}

function parseOdd(text) {
  const value = Number(String(text || "").replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(value) && value > 1 ? value : null;
}

export function ticketDate(post) {
  const slug = /daily-ticket-(\d{4}-\d{2}-\d{2})-/.exec(post.slug || "")?.[1];
  if (slug) return slug;
  const content = post.content?.raw || post.content?.rendered || "";
  const label = /(?:Data biletului|Ticket date):\s*(?:<[^>]+>\s*)*(\d{2})\.(\d{2})\.(\d{4})/.exec(content);
  if (label) return `${label[3]}-${label[2]}-${label[1]}`;
  return String(post.date || "").slice(0, 10) || null;
}

export function rowStatus($, row) {
  const attribute = String($(row).attr("data-status") || "").toLowerCase();
  if (attribute === "win" || attribute === "loss") return attribute;
  const cell = $(row).find("td").last().text();
  if (cell.includes("✅")) return "win";
  if (cell.includes("❌")) return "loss";
  return "pending";
}

export function parseTicketPost(post) {
  const type = (post.categories || []).map(id => TICKET_TYPES[id]).find(Boolean);
  if (!type) return null;
  const html = post.content?.raw || post.content?.rendered || "";
  const $ = cheerio.load(html, null, false);
  let rows = $("table.bilet-pariu tbody tr").toArray();
  if (!rows.length) rows = $("tr[data-id]").toArray();
  const events = rows.map(row => {
    const cells = $(row).find("td");
    if (cells.length < 5) return null;
    return {
      teams: cells.eq(0).text().replace(/\s+/g, " ").trim(),
      pick: cells.eq(3).text().replace(/\s+/g, " ").trim(),
      odd: parseOdd(cells.eq(4).text()),
      status: rowStatus($, row),
    };
  }).filter(Boolean);
  if (!events.length) return null;
  const total = parseOdd($("table.bilet-pariu tfoot td").eq(1).text()) ??
    round(events.reduce((product, event) => product * (event.odd || 1), 1), 3);
  return { postId: post.id, date: ticketDate(post), type, totalOdds: total, events };
}

export function ticketOutcome(ticket) {
  if (ticket.events.some(event => event.status === "loss")) return "loss";
  if (ticket.events.every(event => event.status === "win")) return "win";
  return "pending";
}

function emptyBucket() {
  return {
    tickets: 0, ticketsWon: 0, ticketsLost: 0, ticketsPending: 0,
    events: 0, eventsWon: 0, eventsLost: 0, eventsPending: 0,
    singles: { staked: 0, returned: 0, profit: 0, roi: 0 },
    accumulators: { staked: 0, returned: 0, profit: 0, roi: 0 },
  };
}

function addTicket(bucket, ticket) {
  const outcome = ticketOutcome(ticket);
  bucket.tickets += 1;
  if (outcome === "win") bucket.ticketsWon += 1;
  else if (outcome === "loss") bucket.ticketsLost += 1;
  else bucket.ticketsPending += 1;
  if (outcome !== "pending") {
    bucket.accumulators.staked += 1;
    if (outcome === "win") bucket.accumulators.returned += ticket.totalOdds;
  }
  for (const event of ticket.events) {
    bucket.events += 1;
    if (event.status === "pending" || !event.odd) {
      bucket.eventsPending += 1;
      continue;
    }
    bucket.singles.staked += 1;
    if (event.status === "win") {
      bucket.eventsWon += 1;
      bucket.singles.returned += event.odd;
    } else {
      bucket.eventsLost += 1;
    }
  }
}

function finish(bucket) {
  for (const key of ["singles", "accumulators"]) {
    const sim = bucket[key];
    sim.returned = round(sim.returned);
    sim.profit = round(sim.returned - sim.staked);
    sim.roi = sim.staked ? round((sim.profit / sim.staked) * 100, 1) : 0;
  }
  const decided = bucket.eventsWon + bucket.eventsLost;
  bucket.eventHitRate = decided ? round((bucket.eventsWon / decided) * 100, 1) : 0;
  const ticketsDecided = bucket.ticketsWon + bucket.ticketsLost;
  bucket.ticketHitRate = ticketsDecided ? round((bucket.ticketsWon / ticketsDecided) * 100, 1) : 0;
  return bucket;
}

// One ticket per date and type: the newest post wins if a day was republished.
export function dedupeTickets(tickets) {
  const byKey = new Map();
  for (const ticket of tickets) {
    const key = `${ticket.date}|${ticket.type}`;
    const current = byKey.get(key);
    if (!current || ticket.postId > current.postId) byKey.set(key, ticket);
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

export function summarizeTickets(tickets, month) {
  const { days } = monthBounds(month);
  const inMonth = dedupeTickets(tickets.filter(ticket => ticket.date?.startsWith(`${month}-`)));
  const overall = emptyBucket();
  const byType = { "cota-2": emptyBucket(), "biletul-zilei": emptyBucket() };
  for (const ticket of inMonth) {
    addTicket(overall, ticket);
    addTicket(byType[ticket.type], ticket);
  }

  // Cumulative profit of 1 u.i. on every settled event, day by day.
  const curve = [];
  let running = 0;
  for (let day = 1; day <= days; day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    for (const ticket of inMonth.filter(item => item.date === date)) {
      for (const event of ticket.events) {
        if (event.status === "win" && event.odd) running += event.odd - 1;
        else if (event.status === "loss" && event.odd) running -= 1;
      }
    }
    curve.push({ date, profit: round(running) });
  }

  const topWins = inMonth.flatMap(ticket => ticket.events
    .filter(event => event.status === "win" && event.odd)
    .map(event => ({ ...event, date: ticket.date, type: ticket.type })))
    .sort((a, b) => b.odd - a.odd)
    .slice(0, 3);

  return {
    month,
    overall: finish(overall),
    byType: { "cota-2": finish(byType["cota-2"]), "biletul-zilei": finish(byType["biletul-zilei"]) },
    curve,
    topWins,
    ticketCount: inMonth.length,
  };
}

const LIVE_OUTCOMES = ["won", "lost", "pending", "unverified", "no_more_goals"];

export function summarizeLive(summary) {
  if (!summary || !Number.isInteger(summary.episodes)) return null;
  const outcomes = Object.fromEntries(LIVE_OUTCOMES.map(key => [key, Number(summary.outcomes?.[key] || 0)]));
  const decided = outcomes.won + outcomes.lost;
  const markets = Object.entries(summary.groups?.market || {})
    .map(([market, counts]) => ({
      market,
      won: Number(counts.won || 0),
      lost: Number(counts.lost || 0),
    }))
    .filter(item => item.won + item.lost > 0)
    .map(item => ({ ...item, rate: round((item.won / (item.won + item.lost)) * 100, 1) }))
    .sort((a, b) => (b.won + b.lost) - (a.won + a.lost))
    .slice(0, 4);
  return {
    signals: summary.episodes,
    ...outcomes,
    decided,
    hitRate: decided ? round((outcomes.won / decided) * 100, 1) : 0,
    markets,
  };
}
