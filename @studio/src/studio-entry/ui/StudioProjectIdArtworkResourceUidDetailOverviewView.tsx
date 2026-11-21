import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioArtworkOverview } from "~studio/artwork-authoring/ui/StudioArtworkOverview";

const route = getRouteApi("/_app/studio/$projectId/artwork/$resourceUid/detail/overview");

export const StudioProjectIdArtworkResourceUidDetailOverviewView = createClientOnlyFn(() => {
	const { resourceUid } = route.useParams();
	return <StudioArtworkOverview resourceUid={resourceUid} />;
});
