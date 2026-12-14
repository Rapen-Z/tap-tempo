// Terms of Use: the approved copy from content/terms.json, rendered
// section by section — h1 and lede first, then every section in content
// order under its own id, then the closing band with the page's CTA.

import terms from "../../content/terms.json";
import type { PageContent } from "../../lib/content";
import { siteConfig as config } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { Closing, InlineText } from "./PageBody";

export default function TermsPage() {
  const copy = terms as PageContent;
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} currentPath="/terms/" />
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
            {section.items && section.items.length > 0 ? (
              <ul className="ss-items">
                {section.items.map((item, i) => (
                  <li className="ss-item" key={i}>
                    <h3>{item.title}</h3>
                    <InlineText text={item.body} />
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
        <Closing title={t.closingTitle} ctas={copy.ctas} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
