import test from "node:test";
import assert from "node:assert/strict";
import { parseTicketPost, previousMonth, summarizeLive, summarizeTickets, ticketOutcome } from "../monthly/stats.js";
import { buildSlides, videoMetadata } from "../monthly/slides.js";

const row = (teams, pick, odd, status) => `<tr data-id="abcdefgh" data-status="${status}" data-market="1x2">
  <td><a href="#">${teams}</a></td><td>X / Y</td><td>20:00</td><td><strong>${pick}</strong></td><td><strong>${odd}</strong></td>
  <td>${status === "win" ? "✅" : status === "loss" ? "❌" : "⏳"}</td></tr>`;
const post = (id, date, category, rows, total) => ({
  id, slug: `daily-ticket-${date}-${category === 7 ? "cota-2" : "biletul-zilei"}`, categories: [category], date: `${date}T08:00:00`,
  content: { rendered: `<table class="bilet-pariu"><tbody>${rows.join("")}</tbody><tfoot><tr><td colspan="4">Total</td><td><strong>${total}</strong></td><td></td></tr></tfoot></table>` },
});

const posts = [
  post(10, "2026-11-01", 7, [row("A - B", "1", "1.50", "win"), row("C - D", "2", "1.40", "win")], "2.10"),
  post(11, "2026-11-01", 8, [row("E - F", "GG", "1.80", "win"), row("G - H", "O2.5", "1.70", "loss")], "3.06"),
  post(12, "2026-11-02", 7, [row("I - J", "1", "1.45", "loss"), row("K - L", "X2", "1.35", "pending")], "1.96"),
  post(13, "2026-10-31", 7, [row("Old - Team", "1", "2.00", "win")], "2.00"),
  post(14, "2026-11-01", 7, [row("A - B", "1", "1.50", "win"), row("C - D", "2", "1.40", "win")], "2.10"),
];

test("tickets are parsed from the published table", () => {
  const ticket = parseTicketPost(posts[1]);
  assert.equal(ticket.date, "2026-11-01");
  assert.equal(ticket.type, "biletul-zilei");
  assert.equal(ticket.totalOdds, 3.06);
  assert.deepEqual(ticket.events.map(event => [event.teams, event.odd, event.status]), [["E - F", 1.8, "win"], ["G - H", 1.7, "loss"]]);
  assert.equal(ticketOutcome(ticket), "loss");
});

test("events and units are counted for the month only, once per ticket day", () => {
  const summary = summarizeTickets(posts.map(parseTicketPost), "2026-11");
  assert.equal(summary.ticketCount, 3);
  assert.equal(summary.overall.eventsWon, 3);
  assert.equal(summary.overall.eventsLost, 2);
  assert.equal(summary.overall.eventsPending, 1);
  assert.equal(summary.overall.eventHitRate, 60);
  // Singles: 5 units staked, 1.5 + 1.4 + 1.8 returned.
  assert.deepEqual(summary.overall.singles, { staked: 5, returned: 4.7, profit: -0.3, roi: -6 });
  // Tickets: the pending-and-lost ticket counts as lost; won ticket pays 2.10.
  assert.deepEqual(summary.byType["cota-2"].accumulators, { staked: 2, returned: 2.1, profit: 0.1, roi: 5 });
  assert.equal(summary.curve.length, 30);
  assert.equal(summary.curve[0].profit, 0.7);
  assert.equal(summary.curve.at(-1).profit, -0.3);
  assert.equal(summary.topWins[0].odd, 1.8);
});

test("live summary keeps unsettled signals out of the strike rate", () => {
  const live = summarizeLive({ episodes: 10, outcomes: { won: 6, lost: 2, pending: 1, unverified: 1, no_more_goals: 0 },
    groups: { market: { goal_after_signal: { won: 5, lost: 1 }, home_next_goal: { won: 1, lost: 1 }, match_goals_over: { pending: 1 } } } });
  assert.equal(live.decided, 8);
  assert.equal(live.hitRate, 75);
  assert.deepEqual(live.markets.map(item => item.market), ["goal_after_signal", "home_next_goal"]);
});

test("previous month follows Bucharest time", () => {
  assert.equal(previousMonth(new Date("2026-12-04T07:00:00Z")), "2026-11");
  assert.equal(previousMonth(new Date("2027-01-04T07:00:00Z")), "2026-12");
});

test("slides and metadata are built in both languages", () => {
  const summary = summarizeTickets(posts.map(parseTicketPost), "2026-11");
  for (const language of ["ro", "en"]) {
    const report = { ...summary, language, siteUrl: "https://example.com", live: null };
    const slides = buildSlides(report);
    assert.deepEqual(slides.map(slide => slide.id), ["intro", "events", "tickets", "singles", "accumulators", "top", "outro"]);
    assert.ok(slides.every(slide => slide.narration.length > 20 && slide.html.startsWith("<!DOCTYPE html>")));
    assert.ok(videoMetadata(report).title.length <= 100);
  }
  assert.match(buildSlides({ ...summary, language: "ro", siteUrl: "x", live: null })[0].narration, /noiembrie 2026/);
});
