import type { StudioFileRouteId } from "~/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioCursorDelete } from "~/cursor-authoring/ui/StudioCursorDelete";
export const createStudioProjectIdCursorDeleteViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/cursors/$cursorId/delete"
			| "/studio-demo/studio/$projectId/cursors/$cursorId/delete"
		>,
	) => ({
		component: () => {
			const { cursorId } = getRouteApi(routeId).useParams();
			return (
				<StudioCursorDelete
					key={cursorId}
					cursorId={cursorId}
				/>
			);
		},
	}),
);
