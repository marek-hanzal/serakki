import serakkiPrivacyPolicy from "../../../PRIVACY.md?legal";
import { siteIdentity } from "~/site-head/config/siteIdentity";
import { LegalDocument } from "~/legal-document/ui/LegalDocument";

export function PrivacyPolicy() {
	return (
		<LegalDocument
			document={serakkiPrivacyPolicy}
			source="PRIVACY.md"
			versionLabel="Last updated"
			footer={
				<>
					Privacy contact: <a href={siteIdentity.contact}>support@serakki.dev</a>.
				</>
			}
		/>
	);
}
