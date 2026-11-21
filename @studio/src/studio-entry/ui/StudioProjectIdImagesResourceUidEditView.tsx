import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioVisualEdit } from "~studio/resource-authoring/ui/StudioVisualEdit";

const route = getRouteApi("/_app/studio/$projectId/images/$resourceUid/edit");

export const StudioProjectIdImagesResourceUidEditView = createClientOnlyFn(() => {
	const { resourceUid } = route.useParams();
	const search = route.useSearch();
	return (
		<StudioVisualEdit
			key={resourceUid}
			filter={search.filter ?? "all"}
			query={search.query ?? ""}
			resourceUid={resourceUid}
			type="image"
		/>
	);
});
