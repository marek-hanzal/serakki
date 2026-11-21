import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioImageDeleteSection } from "~studio/image-authoring/ui/StudioImageDeleteSection";

const route = getRouteApi("/_app/studio/$projectId/images/$resourceUid/detail/delete");

export const StudioProjectIdImagesResourceUidDetailDeleteView = createClientOnlyFn(() => {
	const { resourceUid } = route.useParams();
	const search = route.useSearch();
	return (
		<StudioImageDeleteSection
			filter={search.filter ?? "all"}
			query={search.query ?? ""}
			resourceUid={resourceUid}
		/>
	);
});
