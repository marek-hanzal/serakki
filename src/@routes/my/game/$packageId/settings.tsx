import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

export const Route = createFileRoute("/my/game/$packageId/settings")({
	component: lazy(() =>
		import("~/cloud-game/ui/HostedGamePreferences").then((module) => ({
			default: module.HostedGamePreferences,
		})),
	),
});
