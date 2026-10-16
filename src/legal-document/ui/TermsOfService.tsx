import serakkiTerms from "../../../TERMS.md?legal";
import { siteIdentity } from "~/site-head/config/siteIdentity";
import { LegalDocument } from "~/legal-document/ui/LegalDocument";

export function TermsOfService() {
	return (
		<LegalDocument
			document={serakkiTerms}
			source="TERMS.md"
			versionLabel="Version"
			footer={
				<>
					Service and legal contact:{" "}
					<a href={siteIdentity.contact}>support@serakki.dev</a>. Consumer dispute
					resolution: <a href="https://coi.gov.cz/informace-o-adr/">ČOI</a>.
				</>
			}
		/>
	);
}
