import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

export const Route = createFileRoute("/$packageId/")({
	component: lazy(() =>
		import("../../game-entry/ui/HostedGameBoard").then((module) => ({
			default: module.HostedGameBoard,
		})),
	),
});
