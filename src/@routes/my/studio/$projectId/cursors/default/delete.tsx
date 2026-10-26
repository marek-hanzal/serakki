import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/cursors/default/delete")({}).lazy(
	async () => {
		const { StudioCursorDelete } = await import("~/cursor-authoring/ui/StudioCursorDelete");
		return createLazyRoute("/my/studio/$projectId/cursors/default/delete")({
			component: StudioCursorDelete,
		});
	},
);
