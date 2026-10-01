import { createFileRoute } from "@tanstack/react-router";
import { GameOverview } from "../game/ui/GameOverview";
import { GameplaySample } from "../game/ui/GameplaySample";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/game")({
	head: () =>
		readPageHeadFn(
			"/game/",
			"The game — Serakki",
			"Build your own world, discover recipes, connect workshops, and live with your choices in Serakki, a cozy offline economy game.",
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
