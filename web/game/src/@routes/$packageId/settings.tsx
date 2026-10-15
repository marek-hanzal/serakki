import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

export const Route = createFileRoute("/$packageId/settings")({
	component: lazy(() =>
		import("../../game-entry/ui/HostedGamePreferences").then((module) => ({
			default: module.HostedGamePreferences,
		})),
	),
});
