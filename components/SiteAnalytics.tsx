"use client";
// The owner's analytics tags (lib/site-config.json "analyticsTags", kept
// current by Shipsite) load on the production build only. One component in the
// layout renders nothing; a single effect reads the tags and appends each
// vendor's script itself, writing every bootstrap as ordinary code — never as
// script text. Only these vendor addresses appear here.
import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

type PlausibleTag = { src?: string; domain?: string };
type AnalyticsTags = {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: PlausibleTag;
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
    __siteAnalyticsLoaded?: boolean;
  }
}

export default function SiteAnalytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = (siteConfig as unknown as { analyticsTags?: AnalyticsTags }).analyticsTags;
    if (!tags || window.__siteAnalyticsLoaded) return;
    window.__siteAnalyticsLoaded = true;

    const addScript = (src: string, attrs: Record<string, string> = {}) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [key, value] of Object.entries(attrs)) script.setAttribute(key, value);
      document.head.appendChild(script);
    };

    if (tags.ga4) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
    }

    if (tags.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      addScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
    }

    if (tags.clarity) {
      if (!window.clarity) {
        const clarityStub = ((...args: unknown[]) => {
          (clarityStub.q = clarityStub.q || []).push(args);
        }) as ((...args: unknown[]) => void) & { q?: unknown[] };
        window.clarity = clarityStub;
      }
      addScript(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
    }

    if (tags.cloudflare) {
      addScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    if (tags.plausible?.src) {
      addScript(tags.plausible.src, {
        "data-domain": tags.plausible.domain ?? "",
      });
    }
  }, []);

  return null;
}
