import "server-only";
import type { LeadPayload } from "@/lib/leads/schema";

/**
 * Conservative solicitation screening for website leads.
 *
 * Never blocks or drops a lead: a flagged lead is still delivered, only labelled so the
 * owner can triage it. A lead is flagged only when at least two independent signals agree,
 * so a homeowner who mentions "Google reviews" or pastes one link is not flagged. A few phrases
 * that do not occur in genuine roofing inquiries ("pay-per-lead", "review writer", "this isn't a
 * service request") count as two signals on their own.
 */
export type Screening = { label: "possible-solicitation"; reasons: string[] };

const STRONG = /\b(pay[- ]per[- ]lead|review writer|(not|isn'?t|is not) a (service )?(request|inquiry))\b/i;

const SIGNALS: { reason: string; re: RegExp }[] = [
  { reason: "says it is not a service request", re: /\b(not|isn'?t|is not) a (service )?(request|inquiry)\b/i },
  { reason: "offers leads or appointments", re: /\b(pay[- ]per[- ]lead|send(ing)? (over )?(you )?(some |more |exclusive |qualified )?(\w+ )?(roofing )?leads|generate (\w+ )?leads|lead generation|appointment setting|booked appointments)\b/i },
  { reason: "offers reviews", re: /\b(review writer|(buy|sell|gathering|get you) (\w+ )?reviews|reviews? (service|package)s?|5[- ]star reviews for)\b/i },
  { reason: "offers SEO, marketing or web design", re: /\b(seo|search engine optimi[sz]ation|backlinks?|rank (higher |#?1 )?(on|in) google|google ranking|marketing (agency|services)|web ?design|website (redesign|preview)|preview of a new site|new website for|guest post)\b/i },
  { reason: "offers financing, staffing or software", re: /\b(business (loan|funding)|merchant (cash|services)|virtual assistants?|outsourc\w*|our (system|platform|software|tool) (monitors|finds|helps)|free trial|book a (quick )?(call|demo))\b/i },
  { reason: "pitches the business itself", re: /\b(your (business|company|website|team|brand)('s)?\b(?!.{0,20}\broof))|\b(dear|hi|hello),? (business )?owner\b|\bbest person to (talk|speak) (to|with)\b/i },
];
const URL_RE = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]{2,}/i;

export function screenLead(payload: LeadPayload): Screening | undefined {
  const text = `${payload.contact.name}\n${payload.contact.notes}`;
  const reasons = SIGNALS.filter((s) => s.re.test(text)).map((s) => s.reason);
  if (URL_RE.test(payload.contact.notes)) reasons.push("contains a link");
  const score = reasons.length + (STRONG.test(text) ? 1 : 0);
  return score >= 2 ? { label: "possible-solicitation", reasons } : undefined;
}
