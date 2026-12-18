// /how-to-find-the-bpm-of-a-song/ — the guide page: h1, lede and the two
// CTA links on the first screen, then the approved sections and FAQ rendered
// straight from content/how-to-find-the-bpm-of-a-song.json (links and all),
// closing with the page's own CTA band. Same chrome and type as the tool
// pages; no tool of its own — it hands the reader to the site's tools.

import { siteConfig as config } from "../../lib/site-config";
import guide from "../../content/how-to-find-the-bpm-of-a-song.json";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import PageBody, { InlineText } from "./PageBody";

export default function HowToFindBpmPage() {
  const t = uiStringsFor(config.language);
  const content = guide as PageContent;
  // The guide outline references these in-page anchors; each alias sits on
  // the section that actually covers that material, so deep links land on
  // the right reading without renaming the approved section ids.
  const sectionAnchors: Readonly<Record<string, readonly string[]>> = {
    "tapping-technique": ["counting-method", "why-tappers-jump"],
    "cross-checks": ["worked-example", "cross-check"],
    handoff: ["try-it-now"],
  };
  return (
    <>
      <SiteHeader config={config} path="/how-to-find-the-bpm-of-a-song/" />
      <main id="main">
        <section className="ss-hero ss-hero-sub ss-container">
          <h1>{content.h1}</h1>
          <p className="ss-hero-lede"><InlineText text={content.heroText} /></p>
          {content.dateModified ? (
            <p className="ss-note-dim">
              {t.lastUpdated}{" "}
              <time dateTime={content.dateModified}>{content.dateModified}</time>
            </p>
          ) : null}
        </section>
        <PageBody content={content} t={t} sectionAnchors={sectionAnchors} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
