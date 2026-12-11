# Monthly maintenance audit — checklist

Repeatable checks for this site. They also work as a template for other Spotlight builds on Next.js + Tailwind v4 + GSAP. Run the
baseline against **production before changing anything**, then run the same commands after deploy.
Record results in `docs/QA-REPORT.md` and one line in the Maintenance record below.

**Reference implementation:** the December 2026 cycle (below, and `docs/QA-REPORT.md` → "Monthly production audit — Dec 10 2026" onward) is Spotlight's worked example of this workflow:
1. Baseline production.
2. Root-cause fixes in one PR.
3. Verify locally.
4. Deploy.
5. Re-measure production.
6. Write the record.
7. Capture the lessons in SIS.
8. The founder accepts on a physical device.

## 1. Reconcile code and production
- [ ] Production deploys from the branch in `render.yaml` (`branch:`). Confirm the live site serves its head
      (look for a string from the latest commit, or compare built asset names).
- [ ] Open/merged PRs since last audit reviewed; `main` fast-forwarded to the production branch
      (`git merge-base --is-ancestor origin/main origin/<prod-branch>` must succeed).

## 2. Static checks (no browser)
```bash
npm run lint            # TypeScript
npm test                # unit: estimator, lead sink, duplicate prevention, solicitation screening
npm run audit:motion    # motion-lint: rules E1–E4 must be 0; review W1–W4
npm audit --omit=dev    # production dependency vulnerabilities
npm outdated next react gsap
```
`audit:motion` rules, from real production failures:
| Rule | Catches |
| --- | --- |
| E1 | `transition-[transform…]` with Tailwind v4 `translate-/scale-/rotate-` utilities (they set the CSS `translate`/`scale`/`rotate` properties, so the change snaps) |
| E2 | GSAP tweening `clipPath`, `filter` or layout properties (per-frame repaint/relayout) |
| E3 | `@keyframes` animating `filter`, `clip-path`, size or position |
| E4 | `backdrop-filter` in a component that renders `<video>` |
| W1 | `backdrop-filter` on fixed/sticky surfaces |
| W2 | numeric ScrollTrigger `scrub` without a touch branch |
| W3 | `gtag.js` loaded `afterInteractive` |
| W4 | Tailwind transform utility as the initial state of a GSAP-transformed layer |

## 3. Browser checks against production
```bash
npm run audit:live -- https://nextgenroofing.work audit-out --shots      # every sitemap URL, desktop + iPhone (4× CPU)
npm run audit:trace -- https://nextgenroofing.work/ mobile               # hero scroll render cost
npm run audit:trace -- https://nextgenroofing.work/ desktop
```
Acceptance (`audit:live` exits 1 otherwise): 0 uncaught errors, 0 horizontal overflow, CLS ≤ 0.1, LCP ≤ 2.5 s, no page HTTP errors.
Trace: frame p95 ≈ 16.7 ms with 0 frames over 50 ms. RasterTask counts well below the frame count during the hero
(Dec 2026 reference after fixes: desktop ~560 raster tasks / 186 frames; mobile ~170 / 155).
Lighthouse, 3 runs each, median reported (mobile perf ≥ 90; SEO/a11y/best practices ≥ 95):
```bash
CHROME_PATH=/path/to/chrome npx lighthouse@13.6.0 https://nextgenroofing.work/ --quiet --output=json --output-path=lh-mobile-1.json
```

## 4. Manual
- [ ] **Physical iPhone (Safari)**: hero scroll down and back up (three scenes, no jumps when the address bar
      collapses), header hides/shows without flicker, mobile call bar, menu open/close, estimator to result, contact form.
- [ ] Reduced motion (iOS Settings → Accessibility → Motion): the hero is a single still screen with no autoplay.

## 5. Conversion paths
- [ ] Estimator: residential + commercial + "not sure" paths reach a result. The range is labelled ballpark.
- [ ] One labelled test lead through `/contact` (name it `AUDIT TEST – … (please delete)`): the API returns 201, the
      `generate_lead` event is in `dataLayer`, the row appears in the leads sheet. Ask the owner to delete it.
- [ ] Submitting the same request twice returns the same reference (duplicate prevention) and adds one row.
- [ ] `tel:` links in header, mobile bar, footer, final CTA. `click_to_call` event fires.
- [ ] Leads sheet review: duplicates, rows with Status "Review: possible solicitation", any genuine lead mis-flagged
      (tune `src/server/screening.ts` + its tests if so).

## 6. SEO and business facts
- [ ] Sitemap URLs return 200 with unique titles, descriptions and self-canonicals, one H1 each, valid JSON-LD.
- [ ] `robots.txt` allows the site and disallows `/api/`; `*.onrender.com` sends `X-Robots-Tag: noindex`; `www` → apex.
- [ ] BBB rating and Google rating/review count re-checked at the source; update `asOf` only with evidence.
- [ ] Search Console: coverage errors, Core Web Vitals (field data), manual actions.

## Known limitations
- **Duplicate prevention is in memory** (`src/server/dedupe.ts`). The 30-minute fingerprint window lives in the single
  Render instance, so a restart, redeploy or free-tier sleep clears it.
  - **Effect:** a resubmission that straddles a restart can create a second lead. The Apps Script's lead-ID check
    still blocks retries of the *same* submission.
  - **Why accepted:** this needs no extra infrastructure, and the gap is small.
  - **Revisit if:** the site scales to more than one instance, or duplicate rows show up in the monthly sheet review.
    The fix would be a shared store (for example the Apps Script checking a content hash).
- **iOS Safari cannot be tested in the audit environment** (Chromium only, iPhone emulated). §4 is the only WebKit check.
- **`integrations/google-sheets/LeadIntake.gs` is older than the deployed Apps Script** ("Next Gen Roofing — Lead
  Integration", which adds input validation, a header guard and formula-injection escaping). Treat the deployed
  script as the source of truth, and don't redeploy from the repository copy.

## Maintenance record
| Cycle | Production commit | Result | Open owner actions |
| --- | --- | --- | --- |
| 2026-12 (Dec 10–11) | `7fcf0a4` (PR #3 motion/scroll recovery, PR #4 lead protection + audit scripts) | All automated checks met. Mobile Lighthouse performance 93/91/93 (was 83/92/95). Hero scroll frame p95 17 ms (was 33). 0 errors / 0 overflow / CLS 0 on 19 URLs × 2 devices. Duplicate test: one row. Photo attachments and the Next.js upgrade deferred | (a) Founder iPhone acceptance (§4). (b) Delete test rows 11 and 12 ("AUDIT TEST …") in the leads sheet. (c) Optional Status label, see below |

**Owner action (c): spreadsheet Status label for flagged leads.** This needs the account that owns the Apps Script
project "Next Gen Roofing — Lead Integration".
1. Open the project in Apps Script.
2. In `buildRow_`, replace the line `'New',` (the Status column, just before the Raw JSON line) with:
   ```js
   (lead.raw && lead.raw.screening) ? 'Review: possible solicitation' : 'New',
   ```
3. Save, then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. Do not create a new deployment,
   because that changes the URL the website posts to.
4. Optional: run `runSelfTest` from the editor. It should pass and leave no rows.

The patched script passed the same 45-check harness as the deployed one. Without this step, flagged leads still arrive
with Status "New", the email shows the ⚠ screening line, and the Raw JSON column contains `"screening"`.
