import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/cursors/")({}).lazy(async () => {
	const { StudioCursors } = await import("~studio/cursor-authoring/ui/StudioCursors");
	return createLazyRoute("/desktop/studio/$projectId/cursors/")({
		component: StudioCursors,
	});
});
