// The one address refunds and support are asked through. Shown on /refund/ and
// in the pricing plan's refund note; the contact page's address in
// lib/site-config.json is its source.
import { siteConfig } from "./site-config";

const FALLBACK_EMAIL = "support@taptempo.me";

function firstAddress(...values: (string | null | undefined)[]): string {
  for (const value of values) {
    const address = value?.trim();
    if (address && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return address;
  }
  return FALLBACK_EMAIL;
}

/** Support and refund contact email for this site. */
export const SUPPORT_EMAIL: string = firstAddress(siteConfig.contactEmail);
