import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/cursors/$cursorId/edit")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCursorEditViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCursorEditViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/cursors/$cursorId/edit")(
		createStudioProjectIdCursorEditViewFn(
			"/studio-demo/studio/$projectId/cursors/$cursorId/edit",
		),
	);
});
