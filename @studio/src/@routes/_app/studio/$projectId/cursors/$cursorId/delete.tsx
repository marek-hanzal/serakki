import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/cursors/$cursorId/delete")({}).lazy(
	async () => {
		const { StudioProjectIdCursorDeleteView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdCursorDeleteView"
		);
		return createLazyRoute("/_app/studio/$projectId/cursors/$cursorId/delete")({
			component: StudioProjectIdCursorDeleteView,
		});
	},
);
