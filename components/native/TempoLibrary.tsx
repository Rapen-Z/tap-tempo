"use client";

// The tempo library section on the home page: the tempos the visitor saved
// from the tap pad (the pad owns saving and its limit card), listed here with
// editable names, a remove control, the free/pass count, and the CSV export —
// the export moment shows the Pro Pass card when the library is still on the
// free plan and downloads the file once it is not.

import { useEffect, useMemo, useState } from "react";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";
import {
  exportCsv,
  limit as currentLimit,
  load,
  plan,
  refreshSellLive,
  refreshPlan,
  remove as removeTempo,
  rename,
  subscribe,
  type SavedTempo,
} from "../../lib/tempo-store";
import { track } from "../../lib/shipsite-events";
import { OfferCard, type PaywallOffer } from "../Paywall";

export default function TempoLibrary({ t }: { t: UiStrings }) {
  const [tempos, setTempos] = useState<SavedTempo[]>([]);
  const [passLive, setPassLive] = useState(false);
  const [sellLive, setSellLive] = useState(false);
  const [showExportCard, setShowExportCard] = useState(false);
  const [live, setLive] = useState("");

  useEffect(() => {
    setTempos(load());
    const off = subscribe(() => setTempos(load()));
    void refreshPlan().then((p) => setPassLive(p.purchased));
    void refreshSellLive().then(setSellLive);
    return off;
  }, []);

  const cap = passLive ? plan().passLimit : currentLimit();
  const offer: PaywallOffer = useMemo(
    () => ({
      id: "pro-pass",
      tierId: "pro-pass",
      button: t.pwButton,
      terms: (
        <>
          {t.pwTerms} {t.pwRefundNote} <a className="ss-textlink" href="/refund/">{t.planRefundLink}</a>
        </>
      ),
      href: "/api/pay/checkout?plan=pro-pass",
    }),
    [t],
  );

  const onExport = () => {
    if (tempos.length === 0) return;
    if (!passLive) {
      setShowExportCard(true);
      return;
    }
    const csv = exportCsv(tempos);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tap-tempo-library.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setLive(t.exportCsv);
    // The file went out: the site reports the export itself (the kit sees the
    // press through data-shipsite-export on the button; one report wins).
    track("export", { format: "csv" });
    track("first_paid_use", { feature: "export" });
  };

  return (
    <section className="ss-section ss-container" id="library" aria-label={t.libraryTitle}>
      <div className="ss-cols">
        <div className="ss-prose">
          <h2>{t.libraryTitle}</h2>
          <p data-library-count>{formatMessage(t.libraryCount, { count: tempos.length, limit: cap })}</p>
          <p className="ss-note-dim">{t.libraryStorageNote}</p>
          {tempos.length === 0 ? (
            <p className="ss-note-dim">{t.libraryEmpty}</p>
          ) : (
            <ul className="ss-library" data-tool-output="library">
              {tempos.map((tempo) => (
                <li key={tempo.id} className="ss-lib-row">
                  <span className="ss-lib-bpm">
                    {tempo.bpm} {t.bpmUnit}
                  </span>
                  <input
                    className="ss-lib-name"
                    type="text"
                    value={tempo.name}
                    maxLength={40}
                    aria-label={formatMessage(t.libraryNameAria, { bpm: tempo.bpm })}
                    onChange={(e) => rename(tempo.id, e.target.value)}
                  />
                  <span className="ss-lib-sig">
                    {tempo.sig} · {tempo.sub}
                  </span>
                  <button
                    type="button"
                    className="ss-lib-remove"
                    aria-label={formatMessage(t.removeTempoAria, { name: tempo.name })}
                    onClick={() => removeTempo(tempo.id)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="ss-aside">
          <button
            type="button"
            className="ss-quiet"
            data-export-csv
            data-shipsite-export="csv"
            onClick={onExport}
            disabled={tempos.length === 0}
            aria-disabled={tempos.length === 0 ? "true" : undefined}
          >
            {t.exportCsv}
          </button>
          {tempos.length === 0 ? <p className="ss-note-dim">{t.libraryExportColumns}</p> : null}
          {showExportCard && !passLive ? (
            sellLive ? (
              <OfferCard
                moment="export"
                offer={offer}
                title={t.exportTitle}
                bullets={[t.exportBullet1, t.exportBullet2, t.exportBullet3]}
                workaround={t.exportWorkaround}
              />
            ) : (
              <div className="ss-limit-note">
                <p className="ss-note-strong">{t.exportTitle}</p>
                <p className="ss-note-dim">{t.exportWorkaround}</p>
                <p className="ss-note-dim">{t.pwSoon}</p>
              </div>
            )
          ) : null}
        </div>
      </div>
      <p className="ss-sr" aria-live="polite">
        {live}
      </p>
    </section>
  );
}
