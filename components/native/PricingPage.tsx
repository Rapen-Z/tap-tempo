// /pricing/ — a conventional pricing page: the two plans side by side (Free
// and Pro Pass at $2.99 once, the contract's only paid tier), the comparison
// table and FAQ from the approved copy, and the closing band. The Pass
// card's button is the checkout link itself — it never routes through the
// pricing page again.

import { siteConfig as config } from "../../lib/site-config";
import pricing from "../../content/pricing.json";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import PageBody, { InlineText } from "./PageBody";

export default function PricingPage() {
  const t = uiStringsFor(config.language);
  const content = pricing as PageContent;
  const sections = content.sections ?? [];
  const plans = sections.find((s) => s.id === "plans");
  const rest = sections.filter((s) => s.id !== "plans");
  const checkout = content.ctas?.find((c) => c.action === "checkout");
  const free = content.ctas?.find((c) => c.action !== "checkout");
  const passBody = plans?.items?.[1];
  const freeBody = plans?.items?.[0];
  return (
    <>
      <SiteHeader config={config} path="/pricing/" />
      <main id="main">
        <section className="ss-hero ss-hero-sub ss-container">
          <h1>{content.h1}</h1>
          <p className="ss-hero-lede"><InlineText text={content.heroText} /></p>
        </section>
        <section className="ss-section ss-container" id="plans">
          <h2>{plans?.title}</h2>
          {plans?.body ? <div className="ss-prose"><InlineText text={plans.body} /></div> : null}
          <div className="ss-plans">
            <div className="ss-plan">
              <h3>{freeBody?.title}</h3>
              <p className="ss-plan-price">{t.planFreePrice}</p>
              {freeBody ? <div className="ss-plan-body"><InlineText text={freeBody.body} /></div> : null}
              {free ? <a className="ss-quiet" href={free.href ?? "/"}>{free.label}</a> : null}
            </div>
            <div className="ss-plan ss-plan-featured">
              <h3>{passBody?.title}</h3>
              <p className="ss-plan-price" data-shipsite-price-view="pro-pass">{t.planOnce}</p>
              {passBody ? <div className="ss-plan-body"><InlineText text={passBody.body} /></div> : null}
              {checkout ? (
                <a
                  className="ss-primary"
                  href={`/api/pay/checkout?plan=${checkout.product ?? "pro-pass"}`}
                  data-shipsite-checkout
                  data-product={checkout.product ?? "pro-pass"}
                  data-shipsite-cta
                  data-shipsite-moment="page"
                  data-shipsite-offer={checkout.product ?? "pro-pass"}
                >
                  {checkout.label}
                </a>
              ) : null}
              <p className="ss-plan-note">{t.planOnceNote}</p>
              <p className="ss-plan-links">
                <a className="ss-textlink" href="/refund/">{t.planRefundLink}</a>
              </p>
            </div>
          </div>
        </section>
        <PageBody content={{ ...content, sections: rest }} t={t} toolAnchor="plans" />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
