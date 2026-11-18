import LicenseMarkdown from "../../../../EULA.md";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";
import { LegalDocument } from "~web/legal-document/ui/LegalDocument";

export function License() {
	return (
		<LegalDocument
			source="EULA.md"
			footer={
				<>
					Contact:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href={serakkiIdentity.contact}
					>
						support@serakki.dev
					</a>
					. Official community:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href={serakkiIdentity.discord}
					>
						Discord
					</a>
					. Steam terms:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href="https://store.steampowered.com/subscriber_agreement/"
					>
						Steam Subscriber Agreement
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
		>
			<LicenseMarkdown />
		</LegalDocument>
	);
}
