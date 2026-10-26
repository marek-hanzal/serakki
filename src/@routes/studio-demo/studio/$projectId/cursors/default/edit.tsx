import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/cursors/default/edit")(
	{},
).lazy(async () => {
	const { StudioCursorEdit } = await import("~/cursor-authoring/ui/StudioCursorEdit");
	return createLazyRoute("/studio-demo/studio/$projectId/cursors/default/edit")({
		component: StudioCursorEdit,
	});
});
