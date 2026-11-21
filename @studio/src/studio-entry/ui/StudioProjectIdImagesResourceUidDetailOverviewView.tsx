import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioImageOverview } from "~studio/image-authoring/ui/StudioImageOverview";

const route = getRouteApi("/_app/studio/$projectId/images/$resourceUid/detail/overview");

export const StudioProjectIdImagesResourceUidDetailOverviewView = createClientOnlyFn(() => {
	const { resourceUid } = route.useParams();
	return <StudioImageOverview resourceUid={resourceUid} />;
});
