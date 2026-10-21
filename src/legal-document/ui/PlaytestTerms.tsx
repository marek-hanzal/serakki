import playtestTerms from "../../../PLAYTEST.md?html";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";
import { LegalDocument } from "./LegalDocument";

export function PlaytestTerms() {
	return (
		<LegalDocument
			html={playtestTerms}
			source="PLAYTEST.md"
			footer={
				<>
					Playtest and account questions:{" "}
					<a
						className="underline underline-offset-3 hover:text-link-hover"
						href={serakkiIdentity.contact}
					>
						support@serakki.dev
					</a>
					.
				</>
			}
		/>
	);
}
