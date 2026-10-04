import { serakkiPrivacyPolicy } from "../config/serakkiPrivacyPolicy";
import { siteIdentity } from "../../site-head/config/siteIdentity";
import { LegalDocument } from "./LegalDocument";

export function PrivacyPolicy() {
	return (
		<LegalDocument
			title={serakkiPrivacyPolicy.title}
			metadata={
				<p className="legal-version">Last updated {serakkiPrivacyPolicy.updatedAt}</p>
			}
			summary={serakkiPrivacyPolicy.summary}
			sections={serakkiPrivacyPolicy.sections}
			footer={
				<>
					Privacy contact: <a href={siteIdentity.contact}>support@serakki.dev</a>.
				</>
			}
		/>
	);
}
