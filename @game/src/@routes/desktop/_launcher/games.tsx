import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { YourGames } from "~/game-selector/ui/YourGames";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

export const Route = createFileRoute("/desktop/_launcher/games")({
	beforeLoad: () => {
		if (SerakkiBuild.mode === "mini")
			throw redirect({
				to: "/desktop/main-menu",
				replace: true,
			});
	},
	component: createClientOnlyFn(YourGames),
});
