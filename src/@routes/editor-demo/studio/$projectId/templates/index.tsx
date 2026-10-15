import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/templates/")({}).lazy(
	async () => {
		const { StudioProjectIdTemplatesIndexView } = await import(
			"~/editor-entry/ui/StudioProjectIdTemplatesIndexView"
		);
		return createLazyRoute("/editor-demo/studio/$projectId/templates/")(
			StudioProjectIdTemplatesIndexView,
		);
	},
);
