import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/project/detail")({}).lazy(
	async () => {
		const { StudioProjectIdProjectDetailView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdProjectDetailView"
		);
		return createLazyRoute("/studio-demo/studio/$projectId/project/detail")(
			StudioProjectIdProjectDetailView,
		);
	},
);
