import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/cursors/default/edit")({}).lazy(
	async () => {
		const { StudioCursorEdit } = await import("~/cursor-authoring/ui/StudioCursorEdit");
		return createLazyRoute("/desktop/studio/$projectId/cursors/default/edit")({
			component: StudioCursorEdit,
		});
	},
);
