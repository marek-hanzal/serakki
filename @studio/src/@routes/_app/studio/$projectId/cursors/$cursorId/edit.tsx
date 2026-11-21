import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/cursors/$cursorId/edit")({}).lazy(
	async () => {
		const { StudioCursorEdit } = await import("~studio/cursor-authoring/ui/StudioCursorEdit");
		return createLazyRoute("/_app/studio/$projectId/cursors/$cursorId/edit")({
			component: () => {
				const { cursorId } = Route.useParams();
				return (
					<StudioCursorEdit
						key={cursorId}
						cursorId={cursorId}
					/>
				);
			},
		});
	},
);
