import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";
import { YourGames } from "~/game-selector/ui/YourGames";

export const Route = createFileRoute("/desktop/_launcher/games")({
	loader: ({ abortController, context }) =>
		context.rendererRuntime.runPromise(loadProjectCatalogFx, {
			signal: abortController.signal,
		}),
	component: createClientOnlyFn(YourGames),
});
