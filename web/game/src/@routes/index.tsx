import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

export const Route = createFileRoute("/")({
	component: lazy(() =>
		import("../game-entry/ui/HostedDefaultGame").then((module) => ({
			default: module.HostedDefaultGame,
		})),
	),
});
