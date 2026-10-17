import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

export const Route = createFileRoute("/my/game/$packageId/cheats")({
	component: lazy(
		createClientOnlyFn(() =>
			import("~/cloud-game/ui/HostedGameCheats").then((module) => ({
				default: module.HostedGameCheats,
			})),
		),
	),
});
