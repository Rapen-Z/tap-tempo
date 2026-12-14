import privacy from "../../content/privacy.json";
import type { PageContent } from "../../lib/content";
import LegalPage from "./LegalPage";

export default function PrivacyPage() {
  return <LegalPage copy={privacy as PageContent} path="/privacy/" />;
}
