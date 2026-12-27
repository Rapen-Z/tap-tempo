// The Worker's /api router. worker.mjs dispatches every /api/* request here
// before the static asset layer; each handler owns its method checks and
// answers JSON for scripts, redirects for browser navigations.

import { handleAuthConfig, handleAuthStart, handleAuthCallback, handleAuthMe, handleAuthLogout } from "./auth.mjs";
import { handleContact } from "./contact.mjs";
import { handleEvents, handleStats } from "./events.mjs";
import {
  handlePayPlan,
  handlePayStatus,
  handlePayCheckout,
  handlePayReturn,
  handlePayPortal,
  handlePayRestore,
  handlePayWebhook,
} from "./pay.mjs";
import { handleBeats, handleBeatsItem } from "./beats.mjs";
import { json } from "./helpers.mjs";

export async function handleApi(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
  // DELETE /api/beats/<id>: the id rides in the path, so it cannot be a
  // switch case; the collection route below owns GET and POST.
  if (path.startsWith("/api/beats/")) {
    return handleBeatsItem(request, env, path.slice("/api/beats/".length));
  }
  switch (path) {
    case "/api/auth/config":
      return handleAuthConfig(env);
    case "/api/auth/google/start":
      return handleAuthStart(request, env, url);
    case "/api/auth/google/callback":
      return handleAuthCallback(request, env, url);
    case "/api/auth/me":
      return handleAuthMe(request, env);
    case "/api/auth/logout":
      return handleAuthLogout(request, env, url);
    case "/api/pay/plan":
      return handlePayPlan(request, env, url);
    case "/api/pay/status":
      return handlePayStatus(env);
    case "/api/pay/checkout":
      return handlePayCheckout(request, env, url);
    case "/api/pay/return":
      return handlePayReturn(request, env, url);
    case "/api/pay/portal":
      return handlePayPortal(request, env, url);
    case "/api/pay/restore":
      return handlePayRestore(request, env, url);
    case "/api/pay/webhook":
      return handlePayWebhook(request, env);
    case "/api/beats":
      return handleBeats(request, env);
    case "/api/_site/contact":
      return handleContact(request, env);
    case "/api/_site/events":
      return handleEvents(request, env);
    case "/api/_site/stats":
      return handleStats(request, env);
    default:
      return json({ error: "not_found" }, 404);
  }
}
