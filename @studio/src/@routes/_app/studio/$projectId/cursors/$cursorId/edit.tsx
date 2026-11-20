import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/cursors/$cursorId/edit")({}).lazy(
	async () => {
		const { createStudioProjectIdCursorEditViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdCursorEditViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/cursors/$cursorId/edit")(
			createStudioProjectIdCursorEditViewFn("/_app/studio/$projectId/cursors/$cursorId/edit"),
		);
	},
);
