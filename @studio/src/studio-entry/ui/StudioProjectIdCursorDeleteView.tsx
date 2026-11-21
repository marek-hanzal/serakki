import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioCursorDelete } from "~studio/cursor-authoring/ui/StudioCursorDelete";

const route = getRouteApi("/_app/studio/$projectId/cursors/$cursorId/delete");

export const StudioProjectIdCursorDeleteView = createClientOnlyFn(() => {
	const { cursorId } = route.useParams();
	return (
		<StudioCursorDelete
			key={cursorId}
			cursorId={cursorId}
		/>
	);
});
