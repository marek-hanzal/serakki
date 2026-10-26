import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/cursors/")({}).lazy(async () => {
	const { StudioCursors } = await import("~/cursor-authoring/ui/StudioCursors");
	return createLazyRoute("/my/studio/$projectId/cursors/")({
		component: StudioCursors,
	});
});
