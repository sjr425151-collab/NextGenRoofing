# QA Report — 22 Nov 2026

All results below were **measured** against a production build (`next build && next start`) in the cloud build container. Nothing here is estimated.

## Automated tests

| Suite | Result |
| --- | --- |
| Vitest — estimator engine (`npm test`) | **15 / 15 passed** |
| Playwright e2e + axe (`npm run test:e2e`), Desktop Chrome + Pixel 7 | **65 passed, 0 failed** (2 mobile-only tests skipped on the desktop project, by design) |

Coverage of the Playwright suite:

- All 14 public routes: HTTP 200, exactly one `h1`, title, meta description, canonical, **zero console errors**
- **No horizontal overflow** on every route at 320, 375, 390, 430, 768, 1024 and 1440 px
- **axe-core WCAG 2.0/2.1/2.2 A + AA: zero violations** on every route
- Every internal link on every page resolves (200); unknown routes return 404
- `sitemap.xml`, `robots.txt`, and `RoofingContractor` JSON-LD present and correct
- Estimator: residential flow end-to-end → range + demo badge + disclaimer → inspection request → **lead verified in storage with inputs, server-recalculated estimate and assumptions**
- Estimator validation messages; repair → inspection (no price); commercial coating over poor roof → inspection
- **Backend failure (HTTP 502) never shows a success message**
- Server rejects too-fast submissions, filled honeypot, and invalid email
- Contact form success path
- Mobile menu: opens as modal dialog, Escape closes, navigation closes it
- Sticky mobile call bar with working `tel:` link
- Hero: video source selected after first paint, plays, pause control works; scroll sequence reaches the heritage scene and releases normally; **reduced motion** removes the pinned sequence and never loads video; Concept B renders without video

## Lighthouse 13.6 (Chromium, simulated throttling)

Mobile = Lighthouse default (Moto G Power, slow 4G, 4× CPU). Desktop = `--preset=desktop`.

| Form | Page | Perf | A11y | Best Pr. | SEO | LCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mobile | `/` (3 runs) | 89 / 93 / 99 | 100 | 100 | 100 | 0.9–3.1 s | 0 | 120–450 ms |
| mobile | `/residential-roofing` | 95 | 100 | 100 | 100 | 2.2 s | 0 | 200 ms |
| mobile | `/commercial-roofing` | 95 | 100 | 100 | 100 | 2.8 s | 0 | 70 ms |
| mobile | `/roof-repair` | 95 | 100 | 100 | 100 | 2.8 s | 0 | 80 ms |
| mobile | `/flat-roofing` | 98 | 100 | 100 | 100 | 2.2 s | 0 | 100 ms |
| mobile | `/projects` | 93–94 | 100 | 100 | 100 | 3.0–3.1 s | 0 | 60–90 ms |
| mobile | `/projects/full-roof-replacement` | 92–93 | 100 | 100 | 100 | 3.2–3.3 s | 0 | 60–80 ms |
| mobile | `/about` | 95 | 100 | 100 | 100 | 2.7 s | 0 | 150 ms |
| mobile | `/contact` | 99 | 100 | 100 | 100 | 0.8 s | 0 | 120 ms |
| mobile | `/estimate` | 99 | 100 | 100 | 100 | 0.8 s | 0 | 100 ms |
| mobile | `/privacy` | 99 | 100 | 100 | 100 | 0.8 s | 0 | 140 ms |
| desktop | `/` | 100 | 100 | 100 | 100 | 0.3 s | 0 | 0 ms |
| desktop | `/residential-roofing` | 100 | 100 | 100 | 100 | 0.6 s | 0 | 0 ms |
| desktop | `/projects` | 100 | 100 | 100 | 100 | 0.7 s | 0 | 0 ms |
| desktop | `/estimate` | 100 | 100 | 100 | 100 | 0.2 s | 0 | 0 ms |

**Against targets:** Performance ≥ 90 met on every page except one of three homepage mobile runs (89). Accessibility ≥ 95 and SEO ≥ 95: met everywhere (100). CLS ≤ 0.1: 0 everywhere. INP cannot be measured in a lab; TBT (its lab proxy) stays low. **Mobile LCP ≤ 2.5 s is not met** on pages that open with a full-bleed photo (simulated 2.2–3.3 s); the observed (unthrottled) LCP for those images is ~0.5 s. The cost is one ~20 KB AVIF image competing with fonts and CSS under simulated slow 4G. Text-first pages and the homepage (whose LCP element is the headline) load in 0.8–0.9 s.

Variance note: the homepage runs swing between 89 and 99 because Lighthouse's simulation sometimes picks the hero poster image instead of the headline as the LCP element. Home also measured 68 in one run while a video encode was saturating the machine's CPU; that run is excluded as unrepresentative.

## Fixes made during QA

- Scene 1 copy didn't exit on scroll (CSS `animation-fill-mode: both` overrode GSAP) → `backwards`
- Headline entrance used opacity, delaying LCP by ~1.4 s → transform-only entrance for headlines (homepage LCP 4.0 s → 0.9 s)
- Above-the-fold images fetched at Low priority under Next 16 → explicit `fetchPriority="high"`
- Body font preload competed with hero image → only the display font is preloaded
- WCAG 2.5.3 label-in-name on logo link, film play buttons and gallery buttons → names now contain visible text
- Brand red on charcoal failed contrast for small text → `--color-red-bright` (5.5:1) for small text on dark
- Estimator step headings skipped a level on `/estimate` → configurable heading level
- Heritage scene clipped on 375×667 phones; header crowded at 320 px → tightened mobile layout
- Stills labelled “installation” were actually crossfade/decking frames → re-selected and relabelled

## Not tested — needs manual verification before launch

- **Safari (macOS + iOS) and Firefox.** Only Chromium is available in the build environment. Features used are supported in current Safari 17+/Firefox 121+ (`:has()`, `<dialog>`, `svh/dvh`, AV1 with H.264 fallback, CSS `clip-path` animation), but they have not been exercised there. Pay particular attention to: hero scroll scrubbing on iOS Safari, autoplay of the muted hero loop, and the mobile menu dialog.
- **Real devices** (touch scrolling feel, low-end Android performance).
- **Production lead delivery** — the email and webhook sinks are implemented but untested because no credentials/endpoints exist yet. The file sink was verified end to end.
- **Cloudflare Turnstile** — implemented, not exercised (no keys).

## Monthly production audit — Dec 10 2026

Baseline taken from the live site (Chromium desktop 1440×900 and iPhone 13 emulation with 4× CPU throttle; no WebKit/iOS device available in the audit environment).

| Root cause | Fix |
| --- | --- |
| Hero scene 2 used an animated `clip-path` polygon on a full-screen layer holding a video, repainting it on nearly every scroll frame; scene 3 used an animated `clip-path` inset | Opacity/scale crossfade and a `yPercent` slide — compositor-only. Raster tasks while scrolling the hero: desktop 1,312 → 537, mobile 323 → 165 (same local build conditions) |
| Header slide used `transition-[transform]`, but Tailwind v4 `-translate-y-full` sets the CSS `translate` property, so the header snapped in/out instead of sliding (same bug in the estimator's price reveal) | Transition `translate` |
| Header hid/showed on any 4 px direction change (touch momentum, iOS rubber-band) → flicker | 48 px direction-travel hysteresis, clamped to the scrollable range |
| `backdrop-filter: blur` on the solid header, mobile action bar and pause button, over moving video | Opaque surfaces, no backdrop filters |
| Scroll scrub smoothing on touch made scenes keep moving after the finger stopped | `scrub: true` on touch (native momentum), 0.5 s on wheel/trackpad |
| `filter: blur()` in the hero text entrance | Opacity + transform only |
| 250vh/300vh hero felt stuck | 210vh mobile / 260vh desktop, same three scenes |
| Video play/pause called on every scroll update | Only on scene change |
| GA `gtag.js` (~300 ms long tasks) and GSAP evaluated during load | gtag queue defined at hydration, library loaded `lazyOnload` (early events are queued, not dropped); GSAP loads on idle or first scroll/touch/key |
| Homepage told the family story three times (hero scene 3, Intro, Story — two identical "A legacy built to last." headings, the same photo twice) and showed ratings twice | Intro and Reviews sections removed from the homepage; Story retitled "Learned on real roofs." with a finished-job photo on larger screens |
| Reveal-on-scroll animated content again after back-navigation scroll restore | Content already scrolled past is shown immediately |

Verified: unit 17/17; Playwright + axe suite passing (hero test updated for the new scroll length and asserts the legacy heading appears once); 13 pages × 2 profiles with zero page errors and zero horizontal overflow; SEO crawl 19/19 URLs clean; `npm audit --omit=dev` 0 vulnerabilities. BBB rating re-checked (A). Google rating left as dated (not machine-verifiable).

### December close-out (Dec 11 2026)
- **Duplicate prevention** (`src/server/dedupe.ts`): an identical request (same name, phone, email, address, message/estimate) within 30 minutes returns the original reference instead of creating a second lead. Concurrent double-submits deliver once. A retry after a failed or timed-out delivery reuses the same lead ID, so the sheet's own lead-ID check absorbs it. Replays don't count against the rate limit, and the client doesn't fire `generate_lead` twice. Only hashes are kept, in memory, on the single instance.
- **Solicitation screening** (`src/server/screening.ts`): label only, never blocks. Flagged when ≥2 independent signals agree (e.g. lead-selling, review-selling, SEO/web-design pitch, "not a service request", a link). Flagged leads are delivered with `screening` first in the payload, a ⚠ first line in the notification text, and a "[Possible solicitation]" subject (email sink). Tests cover the real pitch patterns received and genuine messages that share their vocabulary.
- **Optional Apps Script update** (owner deploys): Status shows "Review: possible solicitation" instead of "New" for flagged rows. Passes the same 45-check harness as the current script.
- **Reusable checks**: `npm run audit:motion` (static motion rules; flags all 7 defects in the pre-audit code), `npm run audit:live`, `npm run audit:trace`, `npm run check`. Checklist: `docs/MAINTENANCE-AUDIT.md`.
- **Photo attachments**: proposal only, `docs/PROPOSAL-PHOTO-ATTACHMENTS.md`.

### December cycle closed (Dec 11 2026)
Decisions by Spotlight Marketing:

| # | Decision | Status |
| --- | --- | --- |
| 1 | SIS lessons PR approved, subject to change control | **Held.** Change control found the SIS branch was cut from the still-open SIS consolidation PR. Merging it would also merge 15 unreviewed commits / 86 files, and the notes it updates exist only there. It merges after that PR (or after a rebase onto `main` once it lands) |
| 2 | Photo attachments deferred | Deferred to the next cycle or confirmed client demand. Proposal kept at `docs/PROPOSAL-PHOTO-ATTACHMENTS.md` |
| 3 | Spreadsheet-side solicitation status | **Owner action.** Neither the leads sheet nor the Apps Script project is editable by the maintenance account. Steps are in `docs/MAINTENANCE-AUDIT.md` → Maintenance record. The website already labels flagged leads (email ⚠ line, payload `screening`) without it |
| 4 | Duplicate prevention kept as built | In memory, per instance. The limitation is documented in `docs/MAINTENANCE-AUDIT.md` → Known limitations |
| 5 | Next.js upgrade (16.4.6 → 16.5.x) deferred | Re-check in the next cycle's `npm outdated` / `npm audit` step |

**Final acceptance outstanding:** the founder's review on a physical iPhone (checklist §4). No further development in this cycle.
