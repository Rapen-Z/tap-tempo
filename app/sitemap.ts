import type { MetadataRoute } from "next";
import { absoluteSiteUrl, localePublicPath, normalizeRoutePath, siteConfig } from "../lib/site-config";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  // The BPM→ms delay-time calculator page (strat-2026-12-29-a4431e2c) lists
  // itself here directly — de-duplicated against siteConfig.routes so the
  // sitemap carries it exactly once whether or not the route contract list
  // already includes it. Its lastModified is the page content's own date.
  const delayCalculatorPath = "/bpm-to-ms-delay-calculator/";
  const primary: MetadataRoute.Sitemap = [
    ...siteConfig.routes
      .filter((route) => route.index !== false && route.path !== delayCalculatorPath)
      .map((route): MetadataRoute.Sitemap[number] => ({
        url: absoluteSiteUrl(route.path === "/" ? "/" : route.path),
        // The page's own last content change (written when its words are), never the build time.
        ...(route.lastModified ? { lastModified: route.lastModified } : {}),
        changeFrequency: route.path === "/" ? "weekly" : "monthly",
        priority: route.path === "/" ? 1 : 0.7,
      })),
    {
      url: absoluteSiteUrl(delayCalculatorPath),
      lastModified: "2026-12-29",
      changeFrequency: "monthly" as const,
      priority: 0.7,
    },
  ];
  // Locale pages ship in the same sitemap under their public /{code}/ paths;
  // a site without locales contributes nothing here.
  const locales: MetadataRoute.Sitemap = (siteConfig.locales ?? []).flatMap((locale) =>
    locale.routes.filter((route) => route.index !== false).map((route) => ({
      url: absoluteSiteUrl(localePublicPath(locale.code, route.path)),
      ...(route.lastModified ? { lastModified: route.lastModified } : {}),
      changeFrequency: normalizeRoutePath(route.path) === "/" ? "weekly" as const : "monthly" as const,
      priority: normalizeRoutePath(route.path) === "/" ? 0.8 : 0.6,
    })));
  return [...primary, ...locales];
}
