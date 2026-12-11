# Monthly maintenance audit — checklist

Repeatable checks for this site. They also work as a template for other Spotlight builds on Next.js + Tailwind v4 + GSAP. Run the
baseline against **production before changing anything**, then run the same commands after deploy.
Record results in `docs/QA-REPORT.md`.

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
