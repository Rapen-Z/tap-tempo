import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import HowToFindBpmPage from "./HowToFindBpmPage";
import BpmCounterPage from "./BpmCounterPage";
import BpmReferencePage from "./BpmReferencePage";
import { DelayCalculatorPage } from "./DelayCalculator";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import DisclaimerPage from "./DisclaimerPage";
import MetronomePage from "./MetronomePage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";
import LegalPage from "./LegalPage";
import whatIsTapTempoContent from "../../content/what-is-tap-tempo.json";

// /what-is-tap-tempo/ — the "what is tap tempo" guide, rendered with the
// shared skeleton straight from content/what-is-tap-tempo.json (h1 and
// lede, the approved sections, the closing CTA band). Registered in
// nativeRoutes below so prerendering the route no longer trips the site's
// native_route_missing assertion.
function WhatIsTapTempoPage() {
  return (
    <LegalPage
      copy={whatIsTapTempoContent as PageContent}
      path="/what-is-tap-tempo/"
    />
  );
}

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/bpm-counter/": BpmCounterPage,
  "/bpm-reference/": BpmReferencePage,
  "/bpm-to-ms-delay-calculator/": DelayCalculatorPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/disclaimer/": DisclaimerPage,
  "/how-to-find-the-bpm-of-a-song/": HowToFindBpmPage,
  "/metronome/": MetronomePage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
  "/what-is-tap-tempo/": WhatIsTapTempoPage,
};

