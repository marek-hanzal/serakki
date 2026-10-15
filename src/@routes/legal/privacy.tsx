import { createFileRoute } from "@tanstack/react-router";
import serakkiPrivacyPolicy from "../../../PRIVACY.md?legal";
import { PrivacyPolicy } from "~/legal-document/ui/PrivacyPolicy";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/legal/privacy")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/legal/privacy/",
			"Privacy Policy — Serakki",
			serakkiPrivacyPolicy.description,
		);
		return {
			...pageHead,
			meta: [
				...pageHead.meta,
				{
					name: "robots",
					content: "noindex",
				},
			],
		};
	},
	component: PrivacyPage,
});

function PrivacyPage() {
	return <PrivacyPolicy />;
}
