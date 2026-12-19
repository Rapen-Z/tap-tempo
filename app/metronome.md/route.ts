import { markdownResponseForContentKey } from "../../lib/markdown";

export const dynamic = "force-static";

// /metronome.md — plain-text Markdown mirror of /metronome/ (AgentReady).
export async function GET(): Promise<Response> {
  return markdownResponseForContentKey("metronome");
}
