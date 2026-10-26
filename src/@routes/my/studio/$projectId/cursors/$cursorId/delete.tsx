import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/cursors/$cursorId/delete")({}).lazy(
	async () => {
		const { createStudioProjectIdCursorDeleteViewFn } = await import(
			"~/studio-entry/ui/createStudioProjectIdCursorDeleteViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/cursors/$cursorId/delete")(
			createStudioProjectIdCursorDeleteViewFn(
				"/my/studio/$projectId/cursors/$cursorId/delete",
			),
		);
	},
);
