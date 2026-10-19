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

export const Route = createFileRoute("/my/games")({
	head: () => ({
		meta: [
			{
				title: "My Games — Serakki Hub",
			},
		],
	}),
	component: createClientOnlyFn(() => <MyGames />),
});
