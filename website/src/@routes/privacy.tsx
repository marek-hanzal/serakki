import { createFileRoute } from "@tanstack/react-router";
import { LegalPlaceholder } from "../legal/ui/LegalPlaceholder";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/privacy")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/privacy/",
			"Privacy Policy — Serakki",
			"Privacy information for Serakki.",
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
	return <LegalPlaceholder title="Privacy Policy" />;
}
