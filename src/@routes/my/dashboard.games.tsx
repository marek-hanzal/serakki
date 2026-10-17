import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";

const MyGames = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyGames").then((module) => ({
			default: module.MyGames,
		})),
	),
);

export const Route = createFileRoute("/my/dashboard/games")({
	component: MyGames,
});
