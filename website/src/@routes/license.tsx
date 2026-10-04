import { createFileRoute } from "@tanstack/react-router";
import { License } from "../legal/ui/License";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/license")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/license/",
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
