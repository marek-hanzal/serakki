import { createFileRoute } from "@tanstack/react-router";
import { PlayableBoard } from "~/game-shell/ui/PlayableBoard";

export const Route = createFileRoute("/_app/game/$packageId/_scene/board")({
	component: () => <PlayableBoard reveal />,
});
