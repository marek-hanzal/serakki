import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

export const Route = createFileRoute("/my/game/$packageId/board")({
	component: lazy(() =>
		import("~/cloud-game/ui/HostedGameBoard").then((module) => ({
			default: module.HostedGameBoard,
		})),
	),
});
