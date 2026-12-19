// Plain-text Markdown mirrors of every indexable content page — /<page>.md
// (AgentReady, owner request orq_rm4zoq658x). Each mirror is generated from
// the same approved content/<page>.json the HTML page renders: the h1 as the
// title, the meta description as a one-paragraph summary, then the sections
// (prose, lists, steps, tables) and the FAQ — nav, footer, hero pad and
// buttons stripped, every link kept as a link. Served with Content-Type:
// text/markdown by the app/<route>.md/route.ts handlers, one per page.
//
// Server-only: imports loadPageContent, so only route handlers and Server
// Components may import this module (see lib/content-loader.ts).

import { absoluteSiteUrl, siteConfig } from "./site-config";
import type { Route } from "./site-config";
import { loadPageContent } from "./content-loader";
import type { PageContent, PageSection } from "./content";

const zh = String(siteConfig.language ?? "").toLowerCase().startsWith("zh");

/** Collapse a copy block to one clean Markdown paragraph line. */
function inline(text: string | undefined | null): string {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

function cell(text: string): string {
  return inline(text).replace(/\|/g, "\\|");
}

/** The .md URL of a page: "/" becomes /index.md, any other path gets .md. */
export function markdownUrlFor(path: string): string {
  return absoluteSiteUrl(path === "/" ? "/index.md" : `${path.replace(/\/$/, "")}.md`);
}

function sectionLines(section: PageSection): string[] {
  const out: string[] = [];
  const title = inline(section.title);
  if (title) out.push(`## ${title}`, "");
  const body = inline(section.body);
  if (body) out.push(body, "");
  const items = section.items ?? [];
  if (items.length > 0) {
    for (const item of items) out.push(`- **${inline(item.title)}** — ${inline(item.body)}`);
    out.push("");
  }
  const steps = section.steps ?? [];
  if (steps.length > 0) {
    steps.forEach((step, i) => out.push(`${i + 1}. **${inline(step.title)}** — ${inline(step.body)}`));
    out.push("");
  }
  const table = section.table;
  if (table) {
    const caption = inline(table.caption);
    if (caption) out.push(`**${caption}**`, "");
    out.push(`| ${table.columns.map(cell).join(" | ")} |`);
    out.push(`| ${table.columns.map(() => "---").join(" | ")} |`);
    for (const row of table.rows) out.push(`| ${row.cells.map(cell).join(" | ")} |`);
    out.push("");
  }
  return out;
}

/** The full Markdown document for one content route. */
export async function pageMarkdown(route: Route): Promise<string> {
  const content = await loadPageContent(route.contentKey, route);
  const out: string[] = [`# ${inline(content.h1 || content.title || route.title)}`, ""];
  const summary = inline(content.description || content.heroText);
  if (summary) out.push(summary, "");
  out.push(`- ${zh ? "网页" : "Web page"}: ${absoluteSiteUrl(route.path)}`);
  out.push(`- ${zh ? "Markdown 版" : "Markdown version"}: ${markdownUrlFor(route.path)}`);
  if (content.dateModified) out.push(`- ${zh ? "最后更新" : "Last updated"}: ${content.dateModified}`);
  out.push("");
  for (const section of content.sections ?? []) out.push(...sectionLines(section));
  const faq = content.faq ?? [];
  if (faq.length > 0) {
    out.push(zh ? "## 常见问题" : "## FAQ", "");
    for (const entry of faq) out.push(`### ${inline(entry.question)}`, "", inline(entry.answer), "");
  }
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

/** The route handler body for one app/<route>.md/route.ts. */
export async function markdownResponseForContentKey(contentKey: string): Promise<Response> {
  const route = siteConfig.routes.find((candidate) => candidate.contentKey === contentKey);
  if (!route) {
    return new Response("Not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const markdown = await pageMarkdown(route);
  return new Response(markdown, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
