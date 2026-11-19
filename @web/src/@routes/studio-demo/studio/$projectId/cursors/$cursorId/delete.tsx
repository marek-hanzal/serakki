import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/cursors/$cursorId/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCursorDeleteViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCursorDeleteViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/cursors/$cursorId/delete")(
		createStudioProjectIdCursorDeleteViewFn(
			"/studio-demo/studio/$projectId/cursors/$cursorId/delete",
		),
	);
});
