import { createFileRoute, Outlet } from "@tanstack/react-router";
import { GameSearchSchema } from "~/cloud-game/schema/GameSearchSchema";
export const Route = createFileRoute("/my/game")({
	validateSearch: GameSearchSchema,
	component: Outlet,
});
