import { createFileRoute } from "@tanstack/react-router";
import { GameOverview } from "../game/ui/GameOverview";
import { GameplaySample } from "../game/ui/GameplaySample";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/game")({
	head: () =>
		readPageHeadFn(
			"/game/",
			"The game — Serakki",
			"Discover Serakki: play a compact Serakki experience and community games for free in Mini, or explore the original Serakki Experience and create with the full game’s Editor.",
		),
	component: GamePage,
});

function GamePage() {
	return (
		<>
			<div className="paper">
				<GameOverview heading="h1" />
			</div>
			<GameplaySample />
		</>
	);
}
