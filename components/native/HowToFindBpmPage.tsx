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
  return (
    <>
      <SiteHeader config={config} path="/how-to-find-the-bpm-of-a-song/" />
      <main id="main">
        <section className="ss-hero ss-hero-sub ss-container">
          <h1>{content.h1}</h1>
          <p className="ss-hero-lede"><InlineText text={content.heroText} /></p>
        </section>
        <PageBody content={content} t={t} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
