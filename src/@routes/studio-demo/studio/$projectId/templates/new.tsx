import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/templates/new")({}).lazy(
	async () => {
		const { StudioProjectIdTemplatesNewView } = await import(
			"~/studio-entry/ui/StudioProjectIdTemplatesNewView"
		);
		return createLazyRoute("/studio-demo/studio/$projectId/templates/new")(
			StudioProjectIdTemplatesNewView,
		);
	},
);
