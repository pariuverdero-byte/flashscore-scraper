// Renders the monthly results video (slides + narration, no presenter) and
// writes a distribution manifest for publish/platforms/youtube.js.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";
import { buildSlides, videoMetadata } from "./slides.js";

const SITE_KEY = process.env.MONTHLY_SITE_KEY || "pariuverde";
const outputDir = path.resolve(process.env.MONTHLY_OUTPUT_ROOT || "output/monthly", SITE_KEY);
const reportFile = path.join(outputDir, "report.json");
const workDir = path.join(outputDir, "work");
const videoFile = path.join(outputDir, "monthly.mp4");
const manifestFile = path.join(outputDir, "distribution_manifest.json");
const FPS = 30;
const PAD_BEFORE = 0.35;
const PAD_AFTER = 0.75;
const FADE = 0.3;

async function loadChromium() {
  try {
    return (await import("playwright")).chromium;
  } catch {
    return createRequire(import.meta.url)("playwright").chromium;
  }
}

function duration(file) {
  const value = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", file], { encoding: "utf8" }).trim());
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Could not read duration of ${file}`);
  return value;
}

function ffmpeg(args) {
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
}

const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
if (report.status !== "ready") {
  console.log(`[MONTHLY] ${SITE_KEY}: rendering skipped (${report.reason || report.status}).`);
  fs.writeFileSync(manifestFile, JSON.stringify({ status: "skipped", reason: report.reason || null }, null, 2));
  process.exit(0);
}

fs.rmSync(workDir, { recursive: true, force: true });
fs.mkdirSync(workDir, { recursive: true });
const slides = buildSlides(report);

const chromium = await loadChromium();
const browser = await chromium.launch(process.env.MONTHLY_CHROMIUM_PATH ? { executablePath: process.env.MONTHLY_CHROMIUM_PATH } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  for (const [index, slide] of slides.entries()) {
    slide.image = path.join(workDir, `slide_${String(index + 1).padStart(2, "0")}_${slide.id}.png`);
    await page.setContent(slide.html, { waitUntil: "load" });
    await page.screenshot({ path: slide.image, type: "png" });
  }
} finally {
  await browser.close();
}

const segments = [];
for (const [index, slide] of slides.entries()) {
  const base = path.join(workDir, `slide_${String(index + 1).padStart(2, "0")}`);
  fs.writeFileSync(`${base}.txt`, `${slide.narration}\n`, "utf8");
  if (process.env.MONTHLY_SILENT_VOICE === "1") {
    // Layout previews without a TTS engine: silence as long as the narration.
    const seconds = Math.max(2, slide.narration.split(/\s+/).length / 2.6);
    ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", seconds.toFixed(2), "-c:a", "libmp3lame", `${base}.mp3`]);
  } else {
    const voice = spawnSync(process.execPath, ["scripts/generate_voice.js"], {
      stdio: "inherit",
      env: { ...process.env, VOICE_LANGUAGE: report.language, VOICE_SCRIPT_FILE: `${base}.txt`,
        VOICE_AUDIO_FILE: `${base}.mp3`, VOICE_SUBTITLES_FILE: `${base}.srt` },
    });
    if (voice.status !== 0) throw new Error(`Voice generation failed for slide ${slide.id}`);
  }
  const length = Math.max(3.5, PAD_BEFORE + duration(`${base}.mp3`) + PAD_AFTER);
  const segment = `${base}.mp4`;
  const delay = Math.round(PAD_BEFORE * 1000);
  ffmpeg([
    "-loop", "1", "-framerate", String(FPS), "-t", length.toFixed(3), "-i", slide.image,
    "-i", `${base}.mp3`,
    "-filter_complex",
    `[0:v]format=yuv420p,fade=t=in:st=0:d=${FADE},fade=t=out:st=${(length - FADE).toFixed(3)}:d=${FADE}[v];` +
    `[1:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${delay}|${delay},apad[a]`,
    "-map", "[v]", "-map", "[a]", "-t", length.toFixed(3),
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-r", String(FPS), "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-ar", "44100", segment,
  ]);
  segments.push(segment);
  console.log(`[MONTHLY] Slide ${slide.id}: ${length.toFixed(2)}s`);
}

const list = path.join(workDir, "segments.txt");
fs.writeFileSync(list, segments.map(file => `file '${file.replace(/'/g, "'\\''")}'`).join("\n"));
ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", videoFile]);
const total = duration(videoFile);
console.log(`[MONTHLY] Video ${videoFile}: ${total.toFixed(1)}s, ${slides.length} slides.`);

const meta = videoMetadata(report);
const manifest = {
  status: "ready",
  version: 2,
  generatedAt: new Date().toISOString(),
  content: { id: `${SITE_KEY}-monthly-${report.month}`, language: report.language, type: "monthly_results", month: report.month },
  media: { video: videoFile, mimeType: "video/mp4", format: "vertical", aspectRatio: "9:16", durationSeconds: Number(total.toFixed(2)) },
  brand: { name: meta.brand.name, displayName: meta.brand.display, websiteDisplay: meta.brand.website, url: report.siteUrl },
  metadata: { title: meta.title, description: meta.description, tags: meta.tags },
  platforms: {
    youtube: { enabled: true, privacyStatus: process.env.YOUTUBE_PRIVACY_STATUS || "public",
      title: meta.title, description: meta.description, tags: meta.tags, categoryId: "17" },
    tiktok: { enabled: false }, instagram: { enabled: false }, facebook: { enabled: false }, telegram: { enabled: false },
  },
};
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
console.log(`[MONTHLY] Manifest: ${manifest.metadata.title}`);
