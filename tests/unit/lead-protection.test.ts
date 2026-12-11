import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { LeadPayload } from "@/lib/leads/schema";
import { _resetDedupe, deliverOnce, leadFingerprint } from "@/server/dedupe";
import { submitLead } from "@/server/leads";
import { screenLead } from "@/server/screening";

const contact = (notes: string, name = "Pat Homeowner"): LeadPayload => ({
  source: "contact",
  topic: "residential",
  contact: { name, phone: "4195550100", email: "pat@example.com", address: "", preferredContact: "phone", notes },
});

describe("solicitation screening (label only, never blocks)", () => {
  // Patterns seen in real submissions (message text only).
  const pitches = [
    "Hi NextGen Roofing & Construction team, quick note, this isn't a service request. I put together a phone-first preview of a new site for NextGen Roofing & Construction, here: https://demo.example.com/t-roof/",
    "Hello, sorry to bother you. I am a professional customer review writer with four years of experience. My reviews will have a 100% positive impact on your business.",
    "Who would be the best person to talk to about sending over some Toledo roofing leads? We generate quite a few local leads, and the best part is it's a pay-per-lead model.",
    "What if you could discover new customers without spending hours searching online? Our system monitors your chosen websites and forums. Book a quick call: https://example.com",
    "We can get your business to rank #1 on Google with our SEO and backlinks package.",
  ];
  it.each(pitches)("flags: %s", (notes) => {
    expect(screenLead(contact(notes))?.label).toBe("possible-solicitation");
  });

  // Genuine homeowner/commercial messages, including words that overlap with pitches.
  const genuine = [
    "",
    "Roof replacement",
    "I'm listing my house for sale soon and my realtor suggested we get a new roof. I have some questions and took some photos I want to send you. Do you have an email address?",
    "Found you through Google reviews. Water stain on the ceiling after the last storm, can someone look this week?",
    "Does your company handle insurance claims? Hail damage on the north side.",
    "Our business has a flat roof that leaks over the office. See photos at https://photos.example.com/abc",
    "Need a quote for my rental property, the website estimator said 12k-15k, is that right?",
    "We own a small warehouse and need a TPO roof over the loading dock. Is your team available in January?",
  ];
  it.each(genuine)("does not flag: %s", (notes) => {
    expect(screenLead(contact(notes))).toBeUndefined();
  });
});

describe("duplicate prevention", () => {
  beforeEach(() => _resetDedupe());

  it("fingerprint ignores case/whitespace but not content", () => {
    const a = leadFingerprint(contact("Leak over the garage"));
    expect(leadFingerprint(contact("  leak OVER the   garage "))).toBe(a);
    expect(leadFingerprint(contact("Leak over the kitchen"))).not.toBe(a);
    // Conservative: a different name on the same details is kept as its own lead.
    expect(leadFingerprint(contact("Leak over the garage", "Sam Homeowner"))).not.toBe(a);
  });

  it("delivers once; a repeat returns the original ID", async () => {
    let calls = 0;
    const run = (id: string) => { calls++; return Promise.resolve({ id }); };
    const fp = leadFingerprint(contact("Leak"));
    const first = await deliverOnce(fp, run);
    const second = await deliverOnce(fp, run);
    expect(calls).toBe(1);
    expect(second).toMatchObject({ id: first.id, duplicate: true });
  });

  it("concurrent double-submit is delivered once", async () => {
    let calls = 0;
    const run = (id: string) => new Promise<{ id: string }>((r) => { calls++; setTimeout(() => r({ id }), 30); });
    const fp = leadFingerprint(contact("Leak"));
    const [a, b] = await Promise.all([deliverOnce(fp, run), deliverOnce(fp, run)]);
    expect(calls).toBe(1);
    expect(a.id).toBe(b.id);
  });

  it("a retry after a failed delivery re-delivers with the same lead ID", async () => {
    const ids: string[] = [];
    const fp = leadFingerprint(contact("Leak"));
    await expect(deliverOnce(fp, (id) => { ids.push(id); return Promise.reject(new Error("timeout")); })).rejects.toThrow();
    const ok = await deliverOnce(fp, (id) => { ids.push(id); return Promise.resolve(id); });
    expect(ok.duplicate).toBe(false);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it("different requests from the same person are separate leads", async () => {
    let calls = 0;
    const run = (id: string) => { calls++; return Promise.resolve(id); };
    await deliverOnce(leadFingerprint(contact("Leak over garage")), run);
    await deliverOnce(leadFingerprint(contact("Also need gutters quoted")), run);
    expect(calls).toBe(2);
  });
});

describe("screened lead delivery", () => {
  let server: Server; let url = ""; const received: any[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
        const body = JSON.parse(b); received.push(body);
        res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ ok: true, id: body.lead.id }));
      });
    });
    await new Promise<void>((r) => server.listen(0, r));
    url = `http://127.0.0.1:${(server.address() as any).port}/exec`;
    Object.assign(process.env, { LEAD_SINKS: "google-sheet", LEAD_SHEET_WEBHOOK_URL: url, LEAD_SHEET_TOKEN: "good-token" });
  });
  afterAll(() => server.close());

  it("flagged leads are still delivered, labelled first in the payload and the notification", async () => {
    const p = contact("Not a service request. We offer SEO for your business: https://x.example");
    await submitLead(p, undefined, { id: "11111111-1111-4111-8111-111111111111", screening: screenLead(p) });
    const body = received.at(-1);
    expect(body.lead.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(Object.keys(body.lead)[0]).toBe("screening");
    expect(body.text.startsWith("⚠ SCREENING: possible sales solicitation")).toBe(true);
  });

  it("genuine leads are delivered unchanged (no screening field)", async () => {
    await submitLead(contact("Roof replacement"));
    const body = received.at(-1);
    expect(body.lead.screening).toBeUndefined();
    expect(body.text.startsWith("NextGen")).toBe(true);
  });
});
