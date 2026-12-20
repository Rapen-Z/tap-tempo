import refund from "../../content/refund.json";
import type { PageContent } from "../../lib/content";
import { SUPPORT_EMAIL } from "../../lib/support-email";
import LegalPage from "./LegalPage";

// The refund section names the address a refund is asked through, once, here.
const refundWithContact: PageContent = {
  ...(refund as unknown as PageContent),
  sections: (refund as unknown as PageContent).sections.map((section) =>
    section.id === "refund"
      ? {
          ...section,
          body: `${section.body} To ask, email [${SUPPORT_EMAIL}](mailto:${SUPPORT_EMAIL}).`,
        }
      : section,
  ),
};

export default function RefundPage() {
  return <LegalPage copy={refundWithContact} path="/refund/" />;
}
