import { markdownResponseForContentKey } from "../../lib/markdown";

export const dynamic = "force-static";

// /bpm-reference.md — plain-text Markdown mirror of /bpm-reference/ (AgentReady).
export async function GET(): Promise<Response> {
  return markdownResponseForContentKey("bpm-reference");
}
