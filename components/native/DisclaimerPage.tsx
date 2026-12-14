import disclaimer from "../../content/disclaimer.json";
import type { PageContent } from "../../lib/content";
import LegalPage from "./LegalPage";

export default function DisclaimerPage() {
  return <LegalPage copy={disclaimer as PageContent} path="/disclaimer/" />;
}
