import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/cursors/$cursorId/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCursorDeleteViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCursorDeleteViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/cursors/$cursorId/delete")(
		createStudioProjectIdCursorDeleteViewFn(
			"/desktop/studio/$projectId/cursors/$cursorId/delete",
		),
	);
});
