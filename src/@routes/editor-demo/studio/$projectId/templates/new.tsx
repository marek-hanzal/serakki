import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/templates/new")({}).lazy(
	async () => {
		const { StudioProjectIdTemplatesNewView } = await import(
			"~/editor-entry/ui/StudioProjectIdTemplatesNewView"
		);
		return createLazyRoute("/editor-demo/studio/$projectId/templates/new")(
			StudioProjectIdTemplatesNewView,
		);
	},
);
