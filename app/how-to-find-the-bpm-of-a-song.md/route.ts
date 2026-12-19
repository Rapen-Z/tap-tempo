import { markdownResponseForContentKey } from "../../lib/markdown";

export const dynamic = "force-static";

// /how-to-find-the-bpm-of-a-song.md — plain-text Markdown mirror of the
// guide page (AgentReady).
export async function GET(): Promise<Response> {
  return markdownResponseForContentKey("how-to-find-the-bpm-of-a-song");
}
