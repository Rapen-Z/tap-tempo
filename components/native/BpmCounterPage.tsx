// /bpm-counter/ — the same pad as the home page's, answering "count the BPM
// of this song" directly: h1, tool, lede on the first screen, then the
// page's approved sections (what a BPM is, with the tempo-markings table,
// and where people use it) and the closing band.

import { siteConfig as config } from "../../lib/site-config";
import bpmCounter from "../../content/bpm-counter.json";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import TapTempoPad from "./TapTempoPad";
import PageBody, { InlineText } from "./PageBody";
import { MedianDiagram } from "./page-figures";

export default function BpmCounterPage() {
  const t = uiStringsFor(config.language);
  const content = bpmCounter as PageContent;
  return (
    <>
      <SiteHeader config={config} path="/bpm-counter/" />
      <main id="main">
        <section className="ss-hero ss-hero-sub ss-container" id="tool">
          <h1>{content.h1}</h1>
          <TapTempoPad t={t} publishBpm fieldsLabel="More counter settings" />
          <p className="ss-hero-lede"><InlineText text={content.heroText} /></p>
          {content.dateModified ? (
            <p className="ss-note-dim">
              {t.lastUpdated}{" "}
              <time dateTime={content.dateModified}>{content.dateModified}</time>
            </p>
          ) : null}
        </section>
        <PageBody
          content={content}
          t={t}
          toolAnchor="tool"
          media={{
            "median-filter": (
              <div className="ss-media-panel">
                <MedianDiagram />
              </div>
            ),
          }}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
