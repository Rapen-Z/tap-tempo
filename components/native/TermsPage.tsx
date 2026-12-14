import terms from "../../content/terms.json";
import type { PageContent } from "../../lib/content";
import LegalPage from "./LegalPage";

export default function TermsPage() {
  return <LegalPage copy={terms as PageContent} path="/terms/" />;
}
