import { markdownResponseForContentKey } from "../../lib/markdown";

export const dynamic = "force-static";

// /index.md — plain-text Markdown mirror of the home page (AgentReady).
// The llms.txt index links it next to every other page's .md mirror.
export async function GET(): Promise<Response> {
  return markdownResponseForContentKey("home");
}
