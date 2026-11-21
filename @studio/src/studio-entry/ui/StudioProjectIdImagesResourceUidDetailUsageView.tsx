import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioVisualUsage } from "~studio/resource-authoring/ui/StudioVisualUsage";

const route = getRouteApi("/_app/studio/$projectId/images/$resourceUid/detail/usage");

export const StudioProjectIdImagesResourceUidDetailUsageView = createClientOnlyFn(() => {
	const { resourceUid } = route.useParams();
	return (
		<StudioVisualUsage
			resourceUid={resourceUid}
			type="image"
		/>
	);
});
