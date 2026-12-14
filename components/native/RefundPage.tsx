import refund from "../../content/refund.json";
import type { PageContent } from "../../lib/content";
import LegalPage from "./LegalPage";

export default function RefundPage() {
  return <LegalPage copy={refund as PageContent} path="/refund/" />;
}
