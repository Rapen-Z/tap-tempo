import { markdownResponseForContentKey } from "../../lib/markdown";

export const dynamic = "force-static";

// /what-is-tap-tempo.md — plain-text Markdown mirror of the
// guide page (AgentReady).
export async function GET(): Promise<Response> {
  return markdownResponseForContentKey("what-is-tap-tempo");
}
