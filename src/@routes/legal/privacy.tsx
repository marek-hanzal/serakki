import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPolicy } from "~/legal-document/ui/PrivacyPolicy";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/legal/privacy")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/legal/privacy/",
			"Privacy Policy — Serakki",
			"Serakki accounts, essential sessions, hosted projects and saves, local desktop diagnostics and support.",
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
