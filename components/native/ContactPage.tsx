// /contact/ — the way to reach the maker: the form sits where the eye lands
// (right under the h1 and the lede), stores through the site's own Worker
// into D1, and reports its state in the status line. The approved sections
// (what to write about, what to include, what this site cannot help with)
// follow.

import { siteConfig as config } from "../../lib/site-config";
import contact from "../../content/contact.json";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import PageBody, { InlineText } from "./PageBody";
import ContactForm from "./ContactForm";

export default function ContactPage() {
  const t = uiStringsFor(config.language);
  const content = contact as PageContent;
  return (
    <>
      <SiteHeader config={config} path="/contact/" />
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
          <ContactForm t={t} />
        </section>
        <PageBody content={content} t={t} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
