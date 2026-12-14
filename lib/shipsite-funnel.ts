// The selling funnel's one delegate. The platform ships the declaration
// (lib/shipsite-funnel.d.ts); this runtime implements the contract it states:
// paywall_shown when a [data-shipsite-paywall] mark becomes visible, cta_click
// on a press of a [data-shipsite-cta]. First install on a page wins, so the
// page keeps working however many times it is called.

export const eventAliases: Readonly<Record<string, string>> = {};

type Track = (name: string, props: Record<string, string | number | boolean>) => void;

// Marks the funnel reads off an element, in the names the cards set.
const PROP_ATTRS = [
  "data-shipsite-moment",
  "data-shipsite-paywall",
  "data-shipsite-cta",
  "data-shipsite-offer",
  "data-shipsite-export",
  "data-product",
  "data-variant",
  "data-experiment",
] as const;

function funnelProps(el: Element): Record<string, string | number | boolean> {
  const props: Record<string, string | number | boolean> = {};
  const kind = el.getAttribute("data-shipsite-paywall") || el.getAttribute("data-shipsite-cta") || "";
  if (kind) props.kind = kind;
  for (const attr of PROP_ATTRS) {
    const value = el.getAttribute(attr);
    if (value !== null && value !== "") {
      const key = attr.replace(/^data-shipsite-/, "").replace(/^data-/, "");
      if (props[key] === undefined) props[key] = value;
    }
  }
  const path = typeof location !== "undefined" ? location.pathname : "";
  if (path) props.path = path;
  return props;
}

export function installShipsiteFunnel(track: Track, mayReport?: () => boolean): unknown {
  const w = window as any;
  if (w.__shipsiteFunnel) return w.__shipsiteFunnel;
  const seen = new WeakSet<Element>();

  const report = (name: string, el: Element) => {
    if (mayReport && !mayReport()) return;
    if (seen.has(el)) return;
    seen.add(el);
    track(name, funnelProps(el));
  };

  // A paywall card counts as shown once a real part of it is on screen.
  const visible = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) report("paywall_shown", entry.target);
    }
  }, { threshold: 0.4 });

  const scan = (root: ParentNode) => {
    root.querySelectorAll?.("[data-shipsite-paywall]").forEach((el) => visible.observe(el));
  };
  scan(document);
  new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches("[data-shipsite-paywall]")) visible.observe(node);
        scan(node);
      }
    }
  }).observe(document.documentElement, { subtree: true, childList: true });

  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const control = target?.closest?.("[data-shipsite-cta]");
    if (control) report("cta_click", control);
  }, true);

  w.__shipsiteFunnel = { installed: true };
  return w.__shipsiteFunnel;
}
