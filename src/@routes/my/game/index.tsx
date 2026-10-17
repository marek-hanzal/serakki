import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
export const Route = createFileRoute("/my/game/")({
	component: lazy(
		createClientOnlyFn(() =>
			import("~/cloud-game/ui/HostedDefaultGame").then((module) => ({
				default: module.HostedDefaultGame,
			})),
		),
	),
});
