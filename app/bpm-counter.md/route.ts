import { markdownResponseForContentKey } from "../../lib/markdown";

export const dynamic = "force-static";

// /bpm-counter.md — plain-text Markdown mirror of /bpm-counter/ (AgentReady).
export async function GET(): Promise<Response> {
  return markdownResponseForContentKey("bpm-counter");
}
