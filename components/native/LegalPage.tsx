// Shared skeleton for the legal pages: the h1 and lede where the eye lands,
// then the page's approved sections (and FAQ, when the copy carries one) and
// the closing band with the page's approved CTAs. One skeleton, five pages —
// each page's wording stays in its own content/<page>.json.

import { siteConfig as config } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import PageBody, { InlineText } from "./PageBody";

export default function LegalPage({ copy, path }: { copy: PageContent; path: string }) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} path={path} />
      <main id="main">
        <section className="ss-hero ss-hero-sub ss-container">
          <h1>{copy.h1}</h1>
          <p className="ss-hero-lede"><InlineText text={copy.heroText} /></p>
        </section>
        <PageBody content={copy} t={t} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
