// /metronome/ — the pad running as metronome-verify: its fields open (the
// marked inputs the tool spec names), the hint beside the tool, and the
// approved sections (how to use it, the time-signature table, why tap first)
// below.

import { siteConfig as config } from "../../lib/site-config";
import metronome from "../../content/metronome.json";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import TapTempoPad from "./TapTempoPad";
import PageBody, { InlineText } from "./PageBody";
import { GuessVsTapDiagram, GenreBandDiagram } from "./page-figures";

export default function MetronomePage() {
  const t = uiStringsFor(config.language);
  const content = metronome as PageContent;
  return (
    <>
      <SiteHeader config={config} path="/metronome/" />
      <main id="main">
        <section className="ss-hero ss-hero-sub ss-container" id="tool">
          <h1>{content.h1}</h1>
          <TapTempoPad t={t} capability="metronome-verify" fieldsMode="split" publishBpm fieldsLabel="More click settings" />
          <p className="ss-hint">{t.metroHint}</p>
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
            "why-tap-first": (
              <div className="ss-media-panel">
                <GuessVsTapDiagram />
              </div>
            ),
            "bpm-reference-handoff": (
              <div className="ss-media-panel">
                <GenreBandDiagram />
              </div>
            ),
          }}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
