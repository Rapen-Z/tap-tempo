// Disclaimer: the approved copy from content/disclaimer.json, rendered
// section by section — h1 and lede first, then every section in content
// order under its own id, then the closing band with the page's CTA.

import disclaimer from "../../content/disclaimer.json";
import type { PageContent } from "../../lib/content";
import { siteConfig as config } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { Closing, InlineText } from "./PageBody";

export default function DisclaimerPage() {
  const copy = disclaimer as PageContent;
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} currentPath="/disclaimer/" />
      <main id="main">
        <section className="ss-hero ss-hero-sub ss-container">
          <h1>{copy.h1}</h1>
          <p className="ss-hero-lede"><InlineText text={copy.heroText} /></p>
        </section>
        {copy.sections.map((section) => (
          <section className="ss-section ss-container" id={section.id} key={section.id}>
            <h2>{section.title}</h2>
            {section.body ? (
              <div className="ss-prose">
                <InlineText text={section.body} />
              </div>
            ) : null}
          </section>
        ))}
        <Closing title={t.closingTitle} ctas={copy.ctas} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
