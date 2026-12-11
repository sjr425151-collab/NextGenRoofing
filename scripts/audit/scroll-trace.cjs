#!/usr/bin/env node
/**
 * Rendering-cost trace while scrolling a page's first N viewports (the scroll-driven hero).
 * Run it on the deployed site before and after a change, on the same machine, and compare.
 *
 *   node scripts/audit/scroll-trace.cjs https://example.com/ [mobile|desktop] [viewports=3]
 *
 * Prints rAF frame intervals (p50/p95, frames > 50 ms) and Chrome trace totals for Paint, RasterTask,
 * Layout, UpdateLayoutTree (style), Commit and script. Signals to look for:
 *  - Paint/RasterTask counts near the frame count → something repaints every frame (clip-path,
 *    filter, backdrop-filter, layout-property animation). Compositor-only motion keeps raster low.
 *  - Layout count growing with frames → layout-property animation or forced reflow in a scroll handler.
 */
const { chromium, devices } = require("playwright");
const [url, mode = "mobile", vps = "3"] = process.argv.slice(2);
if (!url) { console.error("usage: scroll-trace.cjs <url> [mobile|desktop] [viewports]"); process.exit(2); }
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;

(async () => {
  const b = await chromium.launch({ proxy });
  const prof = mode === "mobile" ? devices["iPhone 13"] : { viewport: { width: 1440, height: 900 } };
  const ctx = await b.newContext({ ...prof, ignoreHTTPSErrors: true });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  if (mode === "mobile") await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await p.goto(url, { waitUntil: "load" });
  await p.waitForTimeout(4000);
  const events = [];
  cdp.on("Tracing.dataCollected", (d) => events.push(...d.value));
  const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
  await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,blink,cc,viz", transferMode: "ReportEvents" });
  await p.evaluate(() => { window.__f = []; let l = performance.now(); const f = (t) => { window.__f.push(t - l); l = t; if (window.__go) requestAnimationFrame(f); }; window.__go = 1; requestAnimationFrame(f); });
  const total = prof.viewport.height * Number(vps);
  for (let y = 0; y < total; y += 60) { await p.mouse.wheel(0, 60); await p.waitForTimeout(16); }
  await p.waitForTimeout(1200);
  const fr = await p.evaluate(() => { window.__go = 0; return window.__f.slice(2); });
  await cdp.send("Tracing.end");
  await done;
  const keep = ["Paint", "RasterTask", "Layout", "UpdateLayoutTree", "Commit", "FunctionCall", "ImageDecodeTask"];
  const sum = {};
  for (const e of events) if (e.ph === "X" && e.dur && keep.includes(e.name)) { (sum[e.name] ??= { n: 0, ms: 0 }).n++; sum[e.name].ms += e.dur / 1000; }
  for (const k in sum) sum[k].ms = Math.round(sum[k].ms);
  const s = [...fr].sort((a, c) => a - c);
  console.log(JSON.stringify({ url, mode, frames: fr.length, p50: +s[Math.floor(s.length * 0.5)].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), over50: fr.filter((x) => x > 50).length, ...sum }));
  await b.close();
})();
