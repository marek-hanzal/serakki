import { createFileRoute } from "@tanstack/react-router";
import { EnteredGameBoard } from "~/game-onboarding/ui/EnteredGameBoard";

export const Route = createFileRoute("/desktop/game/$packageId/_scene/board")({
	component: () => <EnteredGameBoard />,
});
