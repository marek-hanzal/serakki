import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

const MyGames = lazy(() =>
	import("../launcher/ui/MyGames").then((module) => ({
		default: module.MyGames,
	})),
);

export const Route = createFileRoute("/_dashboard/games")({
	component: MyGames,
});
