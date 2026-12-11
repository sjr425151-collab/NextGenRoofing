#!/usr/bin/env node
/**
 * Static motion/performance checks for scroll-driven marketing sites (Tailwind v4 + GSAP + Next.js).
 * Encodes failure classes found in production audits. Exit code 1 on any ERROR; WARN is advisory.
 *
 *   node scripts/audit/motion-lint.mjs [srcDir=src]
 *
 * Rules
 *  E1  transition-[…] that lists `transform` but not `translate`/`scale`/`rotate`, in a class string that
 *      uses Tailwind v4 translate-/scale-/rotate- utilities (they set the individual CSS properties, so
 *      the change snaps instead of animating). Use `transition-transform` or list the property.
 *  E2  GSAP tween animating clipPath / filter / layout properties (width, height, top, left, margin…):
 *      repaints or relayouts every frame. Animate transform/opacity instead.
 *  E3  CSS @keyframes animating filter, clip-path, width/height or top/left.
 *  E4  backdrop-filter in a component that also renders <video> (Safari repaints the blur every frame).
 *  W1  backdrop-filter on a fixed/sticky element (header, action bar): expensive over moving content.
 *  W2  ScrollTrigger `scrub: <number>` with no touch branch (smoothing on top of native momentum drifts).
 *  W3  gtag.js loaded with strategy="afterInteractive" (prefer an inline queue + lazyOnload).
 *  W4  Tailwind translate-/scale- utility as the initial state of an element GSAP also transforms
 *      (GSAP composes with the parsed value → double offset). Heuristic: same element has data-layer/data-*
 *      selector used in a gsap call. Reported as a hint only.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "src");
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = path.join(d, f);
    if (statSync(p).isDirectory()) { if (!/node_modules|\.next/.test(f)) walk(p); }
    else if (/\.(tsx?|jsx?|css)$/.test(f)) files.push(p);
  }
})(root);

const out = [];
const report = (level, rule, file, src, idx, msg) => {
  const line = src.slice(0, idx).split("\n").length;
  out.push({ level, rule, where: `${path.relative(process.cwd(), file)}:${line}`, msg });
};

const TW_INDIVIDUAL = /(^|[\s"'`:])-?(translate-[xy]-|scale-|rotate-)/;
const LAYOUT_PROPS = /\b(clipPath|filter|width|height|top|left|right|bottom|margin\w*|padding\w*)\s*:/;

for (const file of files) {
  const src = readFileSync(file, "utf8");
  const isCss = file.endsWith(".css");

  if (!isCss) {
    // E1 — per string literal containing class names
    for (const m of src.matchAll(/(["'`])((?:(?!\1)[\s\S]){0,800}?)\1/g)) {
      const s = m[2];
      const t = s.match(/transition-\[([^\]]+)\]/);
      if (t && /\btransform\b/.test(t[1]) && !/\b(translate|scale|rotate)\b/.test(t[1]) && TW_INDIVIDUAL.test(s.replace(t[0], ""))) {
        report("ERROR", "E1", file, src, m.index, `transition-[${t[1]}] does not animate Tailwind v4 translate/scale/rotate utilities used here`);
      }
    }
    // E1b — transition list in one constant, utilities applied conditionally elsewhere in the same file
    for (const m of src.matchAll(/transition-\[([^\]]*\btransform\b[^\]]*)\]/g)) {
      const line = src.slice(0, m.index).split("\n").length;
      const already = out.some((o) => o.rule === "E1" && o.where.endsWith(`${path.relative(process.cwd(), file)}:${line}`));
      if (!already && !/\b(translate|scale|rotate)\b/.test(m[1]) && /\b-?(translate-[xy]-(full|\d|px|\[)|scale-(\d|\[))/.test(src)) {
        report("ERROR", "E1", file, src, m.index, `transition-[${m[1]}] in a file that toggles translate/scale utilities — they will snap`);
      }
    }
    // E2 — GSAP tween vars
    if (/from\s+["']gsap|import\(["']gsap/.test(src)) {
      for (const m of src.matchAll(/\.(to|from|fromTo|set)\(\s*[^,]+,\s*(\{[^}]*\})(\s*,\s*(\{[^}]*\}))?/g)) {
        const vars = m[2] + (m[4] ?? "");
        const hit = vars.match(LAYOUT_PROPS);
        if (hit && m[1] !== "set") report("ERROR", "E2", file, src, m.index, `GSAP animates "${hit[1]}" — not compositor-only`);
      }
      // W2
      const scrub = src.search(/scrub:[^,\n}]*\d/);
      if (scrub >= 0 && !/isTouch/.test(src)) {
        report("WARN", "W2", file, src, scrub, "numeric scrub without a touch branch (use scrub: true on touch)");
      }
    }
    // E4 / W1
    const backdrop = src.search(/backdrop-(blur|filter)|backdropFilter/);
    if (backdrop >= 0) {
      if (/<video\b/.test(src)) report("ERROR", "E4", file, src, backdrop, "backdrop-filter in a component that renders <video>");
      else if (/\b(fixed|sticky)\b/.test(src)) report("WARN", "W1", file, src, backdrop, "backdrop-filter on a fixed/sticky surface");
    }
    // W3
    const gt = src.search(/gtag\/js[^\n]*strategy=["']afterInteractive["']|strategy=["']afterInteractive["'][^\n]*gtag\/js/);
    if (gt >= 0) report("WARN", "W3", file, src, gt, "gtag.js loaded afterInteractive; prefer inline queue + lazyOnload");
    // W4
    for (const m of src.matchAll(/data-layer="(\w)"[^>]*className="([^"]*)"/g)) {
      if (/\b-?(translate-|scale-)/.test(m[2]) && new RegExp(`data-layer=${m[1]}`).test(src)) {
        report("WARN", "W4", file, src, m.index, `data-layer=${m[1]} has a Tailwind transform utility and is animated by GSAP`);
      }
    }
  } else {
    // E3 — keyframes bodies
    for (const m of src.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)) {
      const hit = m[2].match(/\b(filter|clip-path|width|height|top|left)\s*:/);
      if (hit) report("ERROR", "E3", file, src, m.index, `@keyframes ${m[1]} animates ${hit[1]}`);
    }
    const bd = src.search(/backdrop-filter/);
    if (bd >= 0 && /position:\s*(fixed|sticky)/.test(src)) report("WARN", "W1", file, src, bd, "backdrop-filter in a stylesheet with fixed/sticky surfaces");
  }
}

for (const o of out) console.log(`${o.level.padEnd(5)} ${o.rule}  ${o.where}  ${o.msg}`);
const errors = out.filter((o) => o.level === "ERROR").length;
console.log(`\nmotion-lint: ${files.length} files, ${errors} error(s), ${out.length - errors} warning(s)`);
process.exit(errors ? 1 : 0);
