"use client";

// Truthful usage proof for the pricing page: the real count of completed tap
// readings in the last 7 days, read from the site's own event store
// (/api/_site/stats → shipsite_events). Renders nothing when the count is 0,
// unknown or the fetch fails — never an invented number, review or user count.

import { useEffect, useState } from "react";
import { formatMessage } from "../../lib/ui-strings";

export default function UsageProof({ template }: { template: string }) {
  const [readings, setReadings] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/_site/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { readings7d?: number | null } | null) => {
        if (alive && d && typeof d.readings7d === "number") setReadings(d.readings7d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (readings === null || readings <= 0) return null;
  return (
    <p className="ss-plan-note" data-usage-proof>
      {formatMessage(template, { count: readings })}
    </p>
  );
}
