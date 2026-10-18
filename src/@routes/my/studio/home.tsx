import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
import { MyDocument } from "~/my/ui/MyDocument";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";

const MyStudioHome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyStudioHome").then((module) => ({
			default: module.MyStudioHome,
		})),
	),
);

export const Route = createFileRoute("/my/studio/home")({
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
	component: createClientOnlyFn(() => (
		<MyDocument>
			<MyStudioHome />
		</MyDocument>
	)),
});
