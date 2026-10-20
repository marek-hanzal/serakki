import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";

export const Route = createFileRoute("/my/studio/home")({
	codeSplitGroupings: [],
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Studio — Serakki",
			},
		],
	}),
	loader: ({ context, abortController }) =>
		context.rendererRuntime.runPromise(loadProjectCatalogFx, {
			signal: abortController.signal,
		}),
	component: lazyRouteComponent(
		createClientOnlyFn(() => import("~/my/ui/MyStudioHome")),
		"MyStudioHome",
	),
});
