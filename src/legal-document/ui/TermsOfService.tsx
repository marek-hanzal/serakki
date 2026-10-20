import serakkiTerms from "../../../TERMS.md?html";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";
import { LegalDocument } from "~/legal-document/ui/LegalDocument";

export function TermsOfService() {
	return (
		<LegalDocument
			html={serakkiTerms}
			source="TERMS.md"
			footer={
				<>
					Service and legal contact:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href={serakkiIdentity.contact}
					>
						support@serakki.dev
					</a>
					. Consumer dispute resolution:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href="https://coi.gov.cz/informace-o-adr/"
					>
						ČOI
					</a>
					.
				</>
			}
		/>
	);
}
