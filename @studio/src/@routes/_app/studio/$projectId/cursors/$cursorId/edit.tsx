import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/cursors/$cursorId/edit")({}).lazy(
	async () => {
		const { StudioProjectIdCursorEditView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdCursorEditView"
		);
		return createLazyRoute("/_app/studio/$projectId/cursors/$cursorId/edit")({
			component: StudioProjectIdCursorEditView,
		});
	},
);
