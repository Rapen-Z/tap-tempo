// Home — the tap tempo tool IS the page. The first screen is ported from the
// approved comp (.shipsite/plan/approved-drafts/home.html): the h1, the pad
// with its readout, the folded metronome options, and the lede set below the
// tool. The delay table follows, fed by the same reading through the page's
// bpm bus; the tempo library carries the saved tempos and its two paid
// moments; the approved sections and the closing band finish the page.

import { siteConfig as config } from "../../lib/site-config";
import home from "../../content/home.json";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import TapTempoPad from "./TapTempoPad";
import DelayCalculator from "./DelayCalculator";
import TempoLibrary from "./TempoLibrary";
import PageBody, { InlineText } from "./PageBody";
import { FlowDiagram, MedianDiagram, PulseDiagram } from "./page-figures";

export default function HomePage() {
  const t = uiStringsFor(config.language);
  const content = home as PageContent;
  const leadContent: PageContent = {
    ...content,
    sections: content.sections.filter((s) => s.id !== "faq"),
  };
  const faqContent: PageContent = {
    ...content,
    sections: content.sections.filter((s) => s.id === "faq"),
  };
  return (
    <>
      <SiteHeader config={config} path="/" />
      <main id="main">
        <section className="ss-hero ss-container" id="tool">
          <div className="ss-hero-head">
            <h1>{content.h1}</h1>
          </div>
          <div className="ss-hero-tool">
            <TapTempoPad t={t} publishBpm showSave />
          </div>
          <div className="ss-hero-intro">
            <p className="ss-hero-lede"><InlineText text={content.heroText} /></p>
            {content.dateModified ? (
              <p className="ss-note-dim">
                {t.lastUpdated}{" "}
                <time dateTime={content.dateModified}>{content.dateModified}</time>
              </p>
            ) : null}
          </div>
        </section>
        <PageBody
          content={leadContent}
          t={t}
          toolAnchor="tool"
          closing={false}
          media={{
            "how-it-works": (
              <div className="ss-media-panel">
                <FlowDiagram />
              </div>
            ),
            "accuracy": (
              <div className="ss-media-panel">
                <MedianDiagram />
              </div>
            ),
            "reading-bpm": (
              <div className="ss-media-panel">
                <PulseDiagram />
              </div>
            ),
          }}
        />
        <DelayCalculator t={t} />
        <TempoLibrary t={t} />
        <PageBody content={faqContent} t={t} toolAnchor="tool" />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
