import { createFileRoute } from "@tanstack/react-router";
import { EditorOverview } from "../editor/ui/EditorOverview";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/editor")({
	head: () =>
		readPageHeadFn(
			"/editor/",
			"The Editor — Serakki",
			"Make your own games, worlds, and scenarios with the included Serakki Editor. Create items, recipes, art, and sound, then play and share your idea.",
		),
	component: EditorPage,
});

function EditorPage() {
	return (
		<div className="paper">
			<EditorOverview heading="h1" />
		</div>
	);
}
