import { markdownResponseForContentKey } from "../../lib/markdown";

export const dynamic = "force-static";

// /contact.md — plain-text Markdown mirror of /contact/ (AgentReady).
export async function GET(): Promise<Response> {
  return markdownResponseForContentKey("contact");
}
