import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioCursorEdit } from "~/cursor-authoring/ui/StudioCursorEdit";
export const createStudioProjectIdCursorEditViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/cursors/$cursorId/edit"
			| "/my/studio/$projectId/cursors/$cursorId/edit"
			| "/studio-demo/studio/$projectId/cursors/$cursorId/edit",
	) => ({
		component: () => {
			const { cursorId } = getRouteApi(routeId).useParams();
			return (
				<StudioCursorEdit
					key={cursorId}
					cursorId={cursorId}
				/>
			);
		},
	}),
);
