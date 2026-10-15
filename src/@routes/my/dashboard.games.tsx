import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

const MyGames = lazy(() =>
	import("~/my/ui/MyGames").then((module) => ({
		default: module.MyGames,
	})),
);

export const Route = createFileRoute("/my/dashboard/games")({
	component: MyGames,
});
