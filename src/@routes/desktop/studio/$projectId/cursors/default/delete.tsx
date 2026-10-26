import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/cursors/default/delete")({}).lazy(
	async () => {
		const { StudioCursorDelete } = await import("~/cursor-authoring/ui/StudioCursorDelete");
		return createLazyRoute("/desktop/studio/$projectId/cursors/default/delete")({
			component: StudioCursorDelete,
		});
	},
);
