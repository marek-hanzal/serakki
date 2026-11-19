import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/cursors/$cursorId/edit")({}).lazy(
	async () => {
		const { createStudioProjectIdCursorEditViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdCursorEditViewFn"
		);
		return createLazyRoute("/desktop/studio/$projectId/cursors/$cursorId/edit")(
			createStudioProjectIdCursorEditViewFn(
				"/desktop/studio/$projectId/cursors/$cursorId/edit",
			),
		);
	},
);
