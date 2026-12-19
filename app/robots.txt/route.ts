import { absoluteSiteUrl } from "../../lib/site-config";

export const dynamic = "force-static";

// /robots.txt — plain-text crawler policy (AgentReady, orq_rm4zoq658x).
// A route handler (like llms.txt) instead of the MetadataRoute builder so
// the file can carry named AI-crawler groups and the Content-Signal line.
//
// /api/ is the Worker's routes, never a page: a crawler that followed a buy
// link to /api/pay/checkout opened a real payment session and a
// checkout_started row (BPM Finder, 2026-12-10).
function openGroup(agent: string): string[] {
  return [`User-agent: ${agent}`, "Allow: /", "Disallow: /api/", ""];
}

export function GET(): Response {
  const lines = [
    // Content-Signal (Cloudflare's convention): search indexing, AI training
    // and AI reference use are all welcome on a free, no-sign-up tool.
    "Content-Signal: search=yes, ai-train=yes",
    "",
    ...openGroup("*"),
    ...openGroup("GPTBot"),
    ...openGroup("ClaudeBot"),
    ...openGroup("PerplexityBot"),
    ...openGroup("Google-Extended"),
    `Sitemap: ${absoluteSiteUrl("/sitemap.xml")}`,
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
