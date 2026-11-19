import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/project/detail")({}).lazy(
	async () => {
		const { StudioProjectIdProjectDetailView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdProjectDetailView"
		);
		return createLazyRoute("/desktop/studio/$projectId/project/detail")(
			StudioProjectIdProjectDetailView,
		);
	},
);
