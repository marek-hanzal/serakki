import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/cursors/$cursorId/delete")({}).lazy(
	async () => {
		const { createStudioProjectIdCursorDeleteViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdCursorDeleteViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/cursors/$cursorId/delete")(
			createStudioProjectIdCursorDeleteViewFn(
				"/_app/studio/$projectId/cursors/$cursorId/delete",
			),
		);
	},
);
