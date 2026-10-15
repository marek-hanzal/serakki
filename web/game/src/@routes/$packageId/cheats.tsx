import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

export const Route = createFileRoute("/$packageId/cheats")({
	component: lazy(() =>
		import("../../game-entry/ui/HostedGameCheats").then((module) => ({
			default: module.HostedGameCheats,
		})),
	),
});
