import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPolicy } from "~web/legal-document/ui/PrivacyPolicy";
import { readPageHeadFn } from "~web/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/legal/privacy")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/legal/privacy/",
			"Privacy Policy — Serakki",
			"Privacy information for the Serakki website, browser previews, desktop games and support.",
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
