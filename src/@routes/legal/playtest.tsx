import { createFileRoute } from "@tanstack/react-router";
import { PlaytestTerms } from "~/legal-document/ui/PlaytestTerms";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

// @PLAYTEST Review/archive this phase route at closure; retain terms needed for already obtained builds.
export const Route = createFileRoute("/legal/playtest")({
	head: () =>
		readPageHeadFn(
			"/legal/playtest",
			"Playtest Terms — Serakki",
			"Free Serakki playtest access, the account reset before Early Access and what comes next.",
		),
	component: PlaytestTerms,
});
