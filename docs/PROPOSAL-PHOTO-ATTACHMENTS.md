# Proposal — optional roof photos on inquiries (not implemented; awaiting approval)

**Why:** a real prospect asked how to send photos because the form couldn't take them. Photos help NextGen
triage leaks and damage before calling back.

## Recommendation: photos saved to the owner's Google Drive through the existing Apps Script

No new vendor, account, credential or paid service. It reuses the lead path that already works.

| Step | Where | Detail |
| --- | --- | --- |
| 1. Pick | Contact form and estimator lead step | Optional "Add photos (up to 3)" input, `accept="image/*"`, works with the iPhone camera/library |
| 2. Shrink and clean | Browser | Re-encode to JPEG, longest side 1,600 px, quality 0.8 (≈250–600 KB each). Re-encoding removes EXIF/GPS location. iPhone HEIC decodes natively in Safari. If a browser can't decode a file, show "Couldn't attach this photo — you can text it to us" and still allow the form to submit |
| 3. Validate | `/api/leads` | Max 3 files, max 1.5 MB each after encoding, a separate 5 MB body limit for requests with photos (32 KB otherwise, as today). Check JPEG magic bytes, then **re-encode again with `sharp`** (already installed with Next.js) so only a freshly generated image is forwarded. Concurrency 1 keeps memory well inside Render's 512 MB |
| 4. Deliver | Apps Script | The lead row is written **first**, exactly as today. Then each photo is saved to a private Drive folder `Website lead photos/<lead-id>/`, and the folder link goes in a new `Photos` column. A photo failure never loses the lead: the row stays, and Photos reads "upload failed — ask the customer to text them" |
| 5. Notify | Existing email | The notification includes the folder link (not attachments), so email size and quota are unaffected |

**Security and privacy:** files are never public (no "anyone with the link" sharing). They are visible only to the sheet owner's
Google account. Rate limits, honeypot, start-time check and duplicate prevention apply unchanged. The privacy policy gets one
sentence about photo handling and retention. Suggested retention: delete photo folders 12 months after the job closes
(a manual or scheduled Apps Script clean-up).

**Costs**
| Item | Cost |
| --- | --- |
| Google Drive storage | $0 (the owner account's free 15 GB is shared with Gmail; ≈0.5 MB per photo → about 25,000 photos) |
| Apps Script | $0 (well within consumer quotas: one execution per lead, requests up to 50 MB) |
| Render | $0 (no plan change; measured headroom covers a 1,600 px re-encode) |
| New vendors, accounts, DNS changes | None |
| Implementation | About 4–6 hours: form UI, server validation and re-encode, Apps Script update (new column + Drive save), unit tests and an end-to-end test against the Apps Script harness |
| Owner action | Paste the updated Apps Script and deploy a new version (about 5 min). The first run asks to grant Drive access |

## Alternatives considered
| Option | Cost | Why not first choice |
| --- | --- | --- |
| "Text photos to (440) 228-5933" link (`sms:`) | $0, about 15 min | Zero infrastructure and probably the fastest win, **if the business line accepts texts** (owner to confirm). Photos aren't attached to the lead record. Can ship alongside the recommendation |
| Email attachments via Resend | Free tier 3,000 emails/month, 100/day | New vendor account and API key, plus SPF/DKIM DNS records on the domain. Attachments sit in an inbox rather than with the lead |
| Direct-to-storage uploads (Cloudflare R2 / S3 presigned URLs) | R2 free tier 10 GB, then about $0.015/GB-month | New account, bucket policy, credentials, CORS and lifecycle rules: infrastructure this site doesn't need |

**Decision needed:** approve the recommendation (optionally with the text-photos link, once the line is confirmed to accept texts).
