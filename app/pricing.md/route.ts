import { markdownResponseForContentKey } from "../../lib/markdown";

export const dynamic = "force-static";

// /pricing.md — plain-text Markdown mirror of /pricing/ (AgentReady).
export async function GET(): Promise<Response> {
  return markdownResponseForContentKey("pricing");
}
