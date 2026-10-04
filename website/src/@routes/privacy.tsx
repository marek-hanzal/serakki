import { createFileRoute } from "@tanstack/react-router";
import { serakkiPrivacyPolicy } from "../legal/config/serakkiPrivacyPolicy";
import { PrivacyPolicy } from "../legal/ui/PrivacyPolicy";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/privacy")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/privacy/",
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
