import fs from 'fs/promises';

const feedPath = process.env.LIVE_FEED_FILE || 'live-betting/data/live_feed.json';
const targets = [
  { url: process.env.PV_LIVE_ENDPOINT, token: process.env.PV_LIVE_TOKEN },
  { url: process.env.GBT_LIVE_ENDPOINT, token: process.env.GBT_LIVE_TOKEN },
].filter((target) => target.url && target.token);

// Short hosting hiccups (connect timeouts, DNS EAI_AGAIN, 503 pages) used to
// fail the whole run and skip the other site. The feed is the full state, so
// re-posting it is safe.
const RETRY_DELAYS_MS = (process.env.LIVE_WP_RETRY_DELAYS_MS || '5000,15000')
  .split(',').map(Number).filter((ms) => ms >= 0);
const retryableStatus = (status) => status === 429 || status >= 500;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function publish(target, body) {
  for (let attempt = 0; ; attempt++) {
    let problem;
    let response;
    try {
      response = await fetch(target.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-PV-Live-Token': target.token },
        body,
        signal: AbortSignal.timeout(30000),
      });
    } catch (error) {
      problem = error; // network error: connect timeout, DNS, reset
    }
    if (response) {
      if (response.ok) return;
      const text = (await response.text()).replace(/\s+/g, ' ').slice(0, 200);
      problem = new Error(`HTTP ${response.status} ${text}`);
      if (!retryableStatus(response.status)) throw problem; // e.g. 401 bad token
    }
    if (attempt >= RETRY_DELAYS_MS.length) throw problem;
    const reason = problem.cause?.code || problem.message;
    console.warn(`[publish] ${target.url}: ${reason}; retry ${attempt + 1}/${RETRY_DELAYS_MS.length}`);
    await sleep(RETRY_DELAYS_MS[attempt]);
  }
}

if (!targets.length) throw new Error('No live WordPress endpoint configured.');
const body = await fs.readFile(feedPath, 'utf8');
const failed = [];
for (const target of targets) {
  try {
    await publish(target, body);
    console.log(`[publish] ${target.url}: OK`);
  } catch (error) {
    failed.push(target.url);
    const reason = error.cause?.code ? `${error.message} (${error.cause.code})` : error.message;
    console.log(`::warning title=Live feed not published::${target.url}: ${reason}`);
  }
}
// One site being briefly down is reported as a warning; the next run (5 min)
// publishes the fresh feed. Fail only when no site received it.
if (failed.length === targets.length) process.exitCode = 1;
