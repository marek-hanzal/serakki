import serakkiLicense from "../../../EULA.md?legal";
import { siteIdentity } from "~/site-head/config/siteIdentity";
import { LegalDocument } from "~/legal-document/ui/LegalDocument";

export function License() {
	return (
		<LegalDocument
			document={serakkiLicense}
			source="EULA.md"
			versionLabel="Version"
			footer={
				<>
					Contact:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href={siteIdentity.contact}
					>
						support@serakki.dev
					</a>
					. Official community:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href={siteIdentity.discord}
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
		/>
	);
}
