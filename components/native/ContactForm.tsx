"use client";

// The contact form. Posts JSON to the site's own Worker (/api/_site/contact),
// which stores the message in D1 and answers with a status; the page prints
// that status in the live status line. No ticket queue in between.

import { useState } from "react";
import type { FormEvent } from "react";
import type { UiStrings } from "../../lib/ui-strings";

type State = "idle" | "sending" | "ok" | "err" | "limit";

export default function ContactForm({ t }: { t: UiStrings }) {
  const [state, setState] = useState<State>("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setState("sending");
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
        }),
      });
      if (res.ok) {
        setState("ok");
        form.reset();
      } else {
        setState(res.status === 429 ? "limit" : "err");
      }
    } catch {
      setState("err");
    }
  }

  const status =
    state === "ok" ? t.formOk
    : state === "limit" ? t.formLimit
    : state === "err" ? t.formErr
    : state === "sending" ? t.formSending
    : "";

  return (
    <form className="ss-form" data-shipsite-contact onSubmit={onSubmit}>
      <label className="ss-field">
        <span className="ss-field-label">{t.formEmail}</span>
        <input type="email" name="email" required autoComplete="email" placeholder={t.formEmailPlaceholder} />
      </label>
      <label className="ss-field">
        <span className="ss-field-label">{t.formMessage}</span>
        <textarea name="message" required rows={6} placeholder={t.formMessagePlaceholder} />
      </label>
      <div className="ss-form-row">
        <button className="ss-primary" type="submit" aria-busy={state === "sending"}>
          {state === "sending" ? t.formSending : t.formSend}
        </button>
        <p className="ss-form-status" data-shipsite-status role="status" aria-live="polite">
          {status}
        </p>
      </div>
    </form>
  );
}
