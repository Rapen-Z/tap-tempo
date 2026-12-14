import cookies from "../../content/cookies.json";
import type { PageContent } from "../../lib/content";
import LegalPage from "./LegalPage";

export default function CookiesPage() {
  return <LegalPage copy={cookies as PageContent} path="/cookies/" />;
}
