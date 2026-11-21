import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/cursors/$cursorId/delete")({}).lazy(
	async () => {
		const { StudioCursorDelete } = await import(
			"~studio/cursor-authoring/ui/StudioCursorDelete"
		);
		return createLazyRoute("/_app/studio/$projectId/cursors/$cursorId/delete")({
			component: () => {
				const { cursorId } = Route.useParams();
				return (
					<StudioCursorDelete
						key={cursorId}
						cursorId={cursorId}
					/>
				);
			},
		});
	},
);
