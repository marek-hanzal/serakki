import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/cursors/$cursorId/edit")({}).lazy(
	async () => {
		const { createStudioProjectIdCursorEditViewFn } = await import(
			"~/studio-entry/ui/createStudioProjectIdCursorEditViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/cursors/$cursorId/edit")(
			createStudioProjectIdCursorEditViewFn("/my/studio/$projectId/cursors/$cursorId/edit"),
		);
	},
);
