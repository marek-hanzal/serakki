import { createFileRoute } from "@tanstack/react-router";
import { PlaytestTerms } from "~/legal-document/ui/PlaytestTerms";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/legal/playtest")({
	head: () =>
		readPageHeadFn(
			"/legal/playtest",
			"Playtest Terms — Serakki",
			"Terms and support contact for earlier official Serakki desktop playtest builds.",
		),
	component: PlaytestTerms,
});
