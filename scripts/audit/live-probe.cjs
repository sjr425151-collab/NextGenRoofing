#!/usr/bin/env node
/**
 * Browser probe for production audits. Loads every sitemap URL in a desktop and an emulated-iPhone
 * profile (4× CPU throttle), wheel-scrolls each page, and checks acceptance thresholds.
 *
 *   node scripts/audit/live-probe.cjs https://example.com [outDir=audit-out] [--shots]
 *
 * Reports per page: uncaught errors, console errors, failed requests, CLS (with sources), LCP, long tasks,
 * rAF frame intervals while scrolling, horizontal overflow. Exit 1 when a threshold fails:
 *   pageerror > 0 · overflowX > 0 · CLS > 0.1 · LCP > 2500 ms · HTTP ≥ 400 on the page itself.
 * Uses HTTPS_PROXY when set (bypassing localhost). Lab numbers from a container are relative,
 * not field data: compare before/after runs made with the same script on the same machine.
 */
const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");

const [base, outDir = "audit-out"] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const shots = process.argv.includes("--shots");
if (!base) { console.error("usage: live-probe.cjs <baseUrl> [outDir] [--shots]"); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;

const profiles = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { ...devices["iPhone 13"] },
};

function observers() {
  window.__ls = []; window.__lcp = 0; window.__lt = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__ls.push({ v: e.value, t: Math.round(e.startTime), src: (e.sources || []).map((s) => `${s.node?.nodeName}.${String(s.node?.className ?? "").slice(0, 40)}`).slice(0, 3) }); }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: true });
}

(async () => {
  const b = await chromium.launch({ proxy });
  const ctx0 = await b.newContext({ ignoreHTTPSErrors: true });
  const sm = await (await ctx0.request.get(new URL("/sitemap.xml", base).href)).text();
  await ctx0.close();
  const paths = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const report = {}; const failures = [];

  for (const [pname, prof] of Object.entries(profiles)) {
    const ctx = await b.newContext({ ...prof, ignoreHTTPSErrors: true });
    await ctx.addInitScript(observers);
    for (const p of paths) {
      const page = await ctx.newPage();
      const errs = [], cons = [], failed = [];
      page.on("pageerror", (e) => errs.push(String(e.message).slice(0, 200)));
      page.on("console", (m) => m.type() === "error" && cons.push(m.text().slice(0, 200)));
      page.on("requestfailed", (q) => { const t = q.failure()?.errorText ?? ""; if (!/ERR_ABORTED/.test(t)) failed.push(`${q.url()} ${t}`); });
      page.on("response", (r) => r.status() >= 400 && failed.push(`${r.url()} ${r.status()}`));
      const cdp = await ctx.newCDPSession(page);
      if (pname === "mobile") await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const res = await page.goto(new URL(p, base).href, { waitUntil: "load", timeout: 60000 });
      await page.waitForTimeout(2500);
      const tag = `${pname}${p === "/" ? "-home" : p.replace(/\//g, "_")}`;
      if (shots) await page.screenshot({ path: path.join(outDir, `${tag}.jpg`), type: "jpeg", quality: 65 });
      await page.evaluate(() => { window.__f = []; let l = performance.now(); const f = (t) => { window.__f.push(t - l); l = t; if (window.__go) requestAnimationFrame(f); }; window.__go = 1; requestAnimationFrame(f); });
      const H = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0, i = 0; y < H && i < 400; y += 120, i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(40); }
      await page.waitForTimeout(800);
      const m = await page.evaluate(() => {
        window.__go = 0;
        const fr = window.__f.slice(2).sort((a, c) => a - c);
        return {
          cls: +window.__ls.reduce((a, e) => a + e.v, 0).toFixed(4), shifts: window.__ls.slice(0, 5), lcp: Math.round(window.__lcp),
          longTasks: window.__lt.length, longestTask: Math.max(0, ...window.__lt),
          frameP95: +(fr[Math.floor(fr.length * 0.95)] ?? 0).toFixed(1), framesOver50: fr.filter((x) => x > 50).length,
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      const row = { status: res?.status(), ...m, errs, cons: [...new Set(cons)], failed: [...new Set(failed)].slice(0, 8) };
      (report[pname] ??= {})[p] = row;
      const bad = [];
      if ((row.status ?? 0) >= 400) bad.push(`HTTP ${row.status}`);
      if (errs.length) bad.push(`${errs.length} uncaught error(s)`);
      if (m.overflowX > 0) bad.push(`horizontal overflow ${m.overflowX}px`);
      if (m.cls > 0.1) bad.push(`CLS ${m.cls}`);
      if (m.lcp > 2500) bad.push(`LCP ${m.lcp}ms`);
      if (bad.length) failures.push(`${pname} ${p}: ${bad.join(", ")}`);
      console.log(`${bad.length ? "FAIL" : "ok  "} ${pname.padEnd(7)} ${p.padEnd(40)} cls=${m.cls} lcp=${m.lcp} lt=${m.longTasks}/${m.longestTask}ms p95=${m.frameP95} ox=${m.overflowX} errs=${errs.length} cons=${row.cons.length} failed=${row.failed.length}`);
      await page.close();
    }
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync(path.join(outDir, "probe-report.json"), JSON.stringify(report, null, 1));
  console.log(`\n${paths.length} URLs × ${Object.keys(profiles).length} profiles. ${failures.length ? "FAILURES:\n  " + failures.join("\n  ") : "All acceptance thresholds met."}`);
  process.exit(failures.length ? 1 : 0);
})();
