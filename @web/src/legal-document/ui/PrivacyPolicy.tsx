import PrivacyMarkdown from "../../../../PRIVACY.md";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";
import { LegalDocument } from "~web/legal-document/ui/LegalDocument";

export function PrivacyPolicy() {
	return (
		<LegalDocument
			source="PRIVACY.md"
			footer={
				<>
					Privacy contact:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href={serakkiIdentity.contact}
					>
						support@serakki.dev
					</a>
					.
				</>
			}
		>
			<PrivacyMarkdown />
		</LegalDocument>
	);
}
