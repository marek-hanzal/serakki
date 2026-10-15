import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/project/detail")({}).lazy(
	async () => {
		const { StudioProjectIdProjectDetailView } = await import(
			"~/editor-entry/ui/StudioProjectIdProjectDetailView"
		);
		return createLazyRoute("/editor-demo/studio/$projectId/project/detail")(
			StudioProjectIdProjectDetailView,
		);
	},
);
