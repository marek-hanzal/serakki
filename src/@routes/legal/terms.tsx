import { createFileRoute } from "@tanstack/react-router";
import serakkiTerms from "../../../TERMS.md?legal";
import { TermsOfService } from "~/legal-document/ui/TermsOfService";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/legal/terms")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/legal/terms/",
			"Terms of Service — Serakki",
			serakkiTerms.description,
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
	component: TermsPage,
});

function TermsPage() {
	return <TermsOfService />;
}
