import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/cursors/")({}).lazy(
	async () => {
		const { StudioCursors } = await import("~studio/cursor-authoring/ui/StudioCursors");
		return createLazyRoute("/studio-demo/studio/$projectId/cursors/")({
			component: StudioCursors,
		});
	},
);
