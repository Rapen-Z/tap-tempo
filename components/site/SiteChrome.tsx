// The site's shared chrome. Every page renders <SiteHeader/> at the top and
// <SiteFooter/> at the bottom; the header carries the skip link, the brand,
// the nav from lib/site-config.json (aria-current on the active link), the
// Guides menu for the tool pages, the contact link, the account area (it
// renders nothing until the owner's sign-in keys land), and a
// phone drawer; the footer lists every published page in config.footerGroups.
// Words come from lib/ui-strings.ts by key; config values arrive via props
// (this module never imports lib/site-config itself). The layout geometry
// (row, nav, group, menu, drawer) is the kit's; the look is globals.css.

"use client";

import { usePathname } from "next/navigation";
import type { SiteConfig } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import { SiteEvents } from "../SiteEvents";
import { AccountArea } from "../AccountArea";

type NavLink = { label: string; href: string };
type FooterGroup = { title: string; links: readonly NavLink[] };

function brandMark(config: SiteConfig) {
  const logo = config.brandLogo;
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo} alt="" width={30} height={30} className="ss-brand-mark" />
  ) : null;
}

function navLinks(
  nav: readonly NavLink[],
  groups: readonly { label: string; items: readonly NavLink[] }[],
  path: string,
  contact: NavLink,
  contactInConfig: boolean,
  /** The phone drawer always offers Contact; the desktop row renders it once, in the actions area. */
  inDrawer = false
) {
  const cur = (href: string) => (path === href ? "page" : undefined);
  return (
    <>
      {nav.map((l) => (
        <a key={`n${l.href}`} href={l.href} aria-current={cur(l.href)}>
          {l.label}
        </a>
      ))}
      {groups.map((g) => (
        <details key={g.label} className="ss-header-group">
          <summary>
            {g.label}
            <span className="ss-caret" aria-hidden="true" />
          </summary>
          <div className="ss-header-drop">
            {g.items.map((l) => (
              <a key={l.href} href={l.href} aria-current={cur(l.href)}>
                {l.label}
              </a>
            ))}
          </div>
        </details>
      ))}
      {contactInConfig || !inDrawer ? null : (
        <a href={contact.href} aria-current={cur(contact.href)}>
          {contact.label}
        </a>
      )}
    </>
  );
}

export function SiteHeader({
  config,
  path,
  currentPath,
  language,
}: {
  config: SiteConfig;
  /** Optional: pages that know their route may pass it; aria-current also works from usePathname alone. */
  path?: string;
  currentPath?: string;
  language?: string;
}) {
  const pathname = usePathname();
  const here = currentPath ?? path ?? pathname ?? "/";
  const t = uiStringsFor(language ?? config.language ?? "en");
  const nav = config.nav ?? [];
  const groups = config.navGroups ?? [];
  const contact: NavLink = { label: t.contactLink, href: "/contact/" };
  const contactInConfig =
    nav.some((l) => l.href === contact.href) ||
    groups.some((g) => g.items.some((l) => l.href === contact.href));
  return (
    <header className="ss-header">
      <SiteEvents />
      <a className="ss-skip" href="#main">
        {t.skipToContent}
      </a>
      <div className="ss-lines">
        <div className="ss-header-row">
          <a className="ss-brand" href="/">
            {brandMark(config)}
            <span className="ss-brand-name">{config.brandName}</span>
          </a>
          <nav className="ss-header-nav" aria-label={t.navAriaMain}>
            {navLinks(nav, groups, here, contact, contactInConfig)}
          </nav>
          <div className="ss-header-actions">
            {contactInConfig ? null : (
              <a className="ss-header-contact" href={contact.href}>
                {contact.label}
              </a>
            )}
            <AccountArea />
          </div>
          <details className="ss-header-menu">
            <summary aria-label={t.menuOpen}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </summary>
            <div className="ss-header-drawer">
              {navLinks(nav, groups, here, contact, contactInConfig, true)}
              <AccountArea layout="list" />
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({
  config,
  language,
}: {
  config: SiteConfig;
  language?: string;
}) {
  const t = uiStringsFor(language ?? config.language ?? "en");
  const groups = (config.footerGroups ?? []) as readonly FooterGroup[];
  const year = new Date().getFullYear();
  return (
    <footer className="ss-footer">
      <div className="ss-lines">
        <div className="ss-container ss-footer-cols">
          <div className="ss-footer-brand">
            <p className="ss-footer-name">
              {brandMark(config)}
              <span>{config.brandName}</span>
            </p>
            {config.footerNote ? <p className="ss-footer-note">{config.footerNote}</p> : null}
          </div>
          {groups.map((g) => (
            <nav key={g.title} className="ss-footer-group" aria-label={g.title}>
              <h2>{g.title}</h2>
              <ul>
                {g.links.map((l) => (
                  <li key={l.href}>
                    <a href={l.href}>{l.label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="ss-container">
          <p className="ss-footer-small">
            © {year} {config.brandName}. {t.footerRights}
          </p>
        </div>
      </div>
    </footer>
  );
}
