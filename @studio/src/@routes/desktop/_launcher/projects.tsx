import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { loadProjectCatalogFx } from "~studio/project-authoring/fx/loadProjectCatalogFx";
import { YourProjects } from "~studio/project-authoring/ui/YourProjects";

export const Route = createFileRoute("/desktop/_launcher/projects")({
	loader: ({ context, abortController }) =>
		context.rendererRuntime.runPromise(
			loadProjectCatalogFx({
				refresh: false,
			}),
			{
				signal: abortController.signal,
			},
		),
	component: createClientOnlyFn(YourProjects),
});
