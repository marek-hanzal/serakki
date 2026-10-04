import { serakkiLicense } from "../config/serakkiLicense";
import { siteIdentity } from "../../site-head/config/siteIdentity";
import { LegalDocument } from "./LegalDocument";

export function License() {
	return (
		<LegalDocument
			title={serakkiLicense.title}
			metadata={
				<>
					<p className="legal-version">Version {serakkiLicense.version}</p>
					<p className="legal-application-start">{serakkiLicense.applicationStart}</p>
				</>
			}
			summary={serakkiLicense.summary}
			sections={serakkiLicense.sections}
			footer={
				<>
					Contact: <a href={siteIdentity.contact}>support@serakki.dev</a>. Official
					community: <a href={siteIdentity.discord}>Discord</a>. Steam terms:{" "}
					<a href="https://store.steampowered.com/subscriber_agreement/">
						Steam Subscriber Agreement
					</a>
					. Consumer dispute resolution:{" "}
					<a href="https://coi.gov.cz/informace-o-adr/">ČOI</a>.
				</>
			}
		/>
	);
}
