import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { LeadPayload } from "@/lib/leads/schema";

/**
 * Server-side duplicate prevention for lead submissions.
 *
 * The same person sending the same request again within the window (double tap, retry after a
 * slow response, back-and-resubmit) gets the original confirmation instead of a second lead.
 * Changed content (a different message, address or estimate) is a new lead.
 *
 * Retries after a failed or timed-out delivery reuse the original lead ID, so a delivery that
 * actually landed (e.g. the sheet wrote the row but the response timed out) is de-duplicated
 * by the destination's own lead-ID check instead of creating a second row.
 *
 * In-memory and per instance (the site runs as a single instance). Only hashes are held.
 */
const WINDOW_MS = 30 * 60_000;
const MAX_ENTRIES = 2000;

type Entry<T> = { id: string; at: number; result?: T; inflight?: Promise<T> };
const entries = new Map<string, Entry<unknown>>();

const norm = (s: string | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

export function leadFingerprint(p: LeadPayload) {
  const c = p.contact;
  const parts = [p.source, norm(c.name), c.phone.slice(-10), norm(c.email), norm(c.address), norm(c.notes)];
  if (p.source === "contact") parts.push(p.topic);
  else parts.push(JSON.stringify(p.estimate), (p.issues ?? []).join(","));
  return createHash("sha256").update(parts.join("\u0000")).digest("hex");
}

function prune(now: number) {
  for (const [k, e] of entries) if (now - e.at > WINDOW_MS && !e.inflight) entries.delete(k);
  while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
}

/**
 * Runs `deliver(id)` at most once per fingerprint per window.
 * Returns `{ duplicate: true }` with the original result when it already succeeded (or is in flight).
 */
export async function deliverOnce<T>(fingerprint: string, deliver: (id: string) => Promise<T>): Promise<{ id: string; result: T; duplicate: boolean }> {
  const now = Date.now();
  prune(now);
  const prior = entries.get(fingerprint) as Entry<T> | undefined;
  const fresh = prior && now - prior.at <= WINDOW_MS ? prior : undefined;
  if (fresh?.result !== undefined) return { id: fresh.id, result: fresh.result, duplicate: true };
  if (fresh?.inflight) return { id: fresh.id, result: await fresh.inflight, duplicate: true };

  const entry: Entry<T> = { id: fresh?.id ?? randomUUID(), at: fresh?.at ?? now };
  entries.set(fingerprint, entry);
  entry.inflight = deliver(entry.id);
  try {
    entry.result = await entry.inflight;
    return { id: entry.id, result: entry.result, duplicate: false };
  } finally {
    // On failure the entry keeps its ID (no result) so a retry re-delivers with the same lead ID.
    entry.inflight = undefined;
  }
}

/** Test helper. */
export function _resetDedupe() {
  entries.clear();
}
