import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/cursors/default/delete")(
	{},
).lazy(async () => {
	const { StudioCursorDelete } = await import("~/cursor-authoring/ui/StudioCursorDelete");
	return createLazyRoute("/studio-demo/studio/$projectId/cursors/default/delete")({
		component: StudioCursorDelete,
	});
});
