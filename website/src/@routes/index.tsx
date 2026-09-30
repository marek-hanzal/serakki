import { createFileRoute } from "@tanstack/react-router";
import { About } from "../about/ui/About";
import { AgentsOverview } from "../agents/ui/AgentsOverview";
import { Downloads } from "../download/ui/Downloads";
import { EditorOverview } from "../editor/ui/EditorOverview";
import { GameOverview } from "../game/ui/GameOverview";
import { GameplaySample } from "../game/ui/GameplaySample";
import { Hero } from "../home/ui/Hero";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/")({
	head: () =>
		readPageHeadFn(
			"/",
			"Serakki — A little world of possibilities",
			"Serakki is a cozy offline game about building a little world, trying unlikely combinations, and discovering recipes. Includes an Editor and MCP for AI agents.",
		),
	component: HomePage,
});

function HomePage() {
	return (
		<>
			<Hero />
			<div className="paper">
				<Downloads />
				<GameOverview
					examples="intro"
					autoStartProduction={false}
				/>
				<EditorOverview />
			</div>
			<GameplaySample />
			<AgentsOverview />
			<About />
		</>
	);
}
