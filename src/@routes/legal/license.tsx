import { createFileRoute } from "@tanstack/react-router";
import { License } from "~/legal-document/ui/License";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/legal/license")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/legal/license/",
			"License — Serakki",
			"License information for Serakki.",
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
	component: LicensePage,
});

function LicensePage() {
	return <License />;
}
