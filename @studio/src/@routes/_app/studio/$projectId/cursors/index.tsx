import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/cursors/")({}).lazy(async () => {
	const { StudioCursors } = await import("~studio/cursor-authoring/ui/StudioCursors");
	return createLazyRoute("/_app/studio/$projectId/cursors/")({
		component: StudioCursors,
	});
});
