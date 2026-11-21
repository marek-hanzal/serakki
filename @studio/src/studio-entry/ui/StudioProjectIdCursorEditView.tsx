import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioCursorEdit } from "~studio/cursor-authoring/ui/StudioCursorEdit";

const route = getRouteApi("/_app/studio/$projectId/cursors/$cursorId/edit");

export const StudioProjectIdCursorEditView = createClientOnlyFn(() => {
	const { cursorId } = route.useParams();
	return (
		<StudioCursorEdit
			key={cursorId}
			cursorId={cursorId}
		/>
	);
});
