import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";
import { YourGames } from "~/game-selector/ui/YourGames";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { z } from "zod";

const DesktopYourGames = () => {
	const { initialCollection } = Route.useSearch();
	return <YourGames initialCollection={initialCollection} />;
};

export const Route = createFileRoute("/desktop/_launcher/games")({
	validateSearch: z.object({
		initialCollection: z
			.enum([
				"games",
				"projects",
			])
			.optional(),
	}),
	beforeLoad: () => {
		if (SerakkiBuild.mode === "mini")
			throw redirect({
				to: "/desktop/main-menu",
				replace: true,
			});
	},
	loader: ({ abortController, context }) =>
		context.rendererRuntime.runPromise(
			loadProjectCatalogFx({
				refresh: false,
			}),
			{
				signal: abortController.signal,
			},
		),
	component: createClientOnlyFn(DesktopYourGames),
});
