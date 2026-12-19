// /bpm-reference/ — the genre-ranges guide: h1 and lede on the first screen,
// then the approved sections and FAQ rendered straight from
// content/bpm-reference.json (links and all), closing with the page's own CTA
// band. Same chrome and type as the other guide page; no tool of its own —
// it hands the reader to the site's tools.

import { siteConfig as config } from "../../lib/site-config";
import guide from "../../content/bpm-reference.json";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import PageBody, { InlineText } from "./PageBody";

export default function BpmReferencePage() {
  const t = uiStringsFor(config.language);
  const content = guide as PageContent;
  return (
    <>
      <SiteHeader config={config} path="/bpm-reference/" />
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
        <PageBody content={content} t={t} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
