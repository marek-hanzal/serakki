import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioArtworkDeleteSection } from "~studio/artwork-authoring/ui/StudioArtworkDeleteSection";

const route = getRouteApi("/_app/studio/$projectId/artwork/$resourceUid/detail/delete");

export const StudioProjectIdArtworkResourceUidDetailDeleteView = createClientOnlyFn(() => {
	const { resourceUid } = route.useParams();
	const search = route.useSearch();
	return (
		<StudioArtworkDeleteSection
			filter={search.filter ?? "all"}
			query={search.query ?? ""}
			resourceUid={resourceUid}
		/>
	);
});
