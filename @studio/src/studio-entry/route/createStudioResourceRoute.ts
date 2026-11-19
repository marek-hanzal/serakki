import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioResourceRoute = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/artwork/$resourceUid"
		| "/studio-demo/studio/$projectId/artwork/$resourceUid"
		| "/desktop/studio/$projectId/images/$resourceUid"
		| "/studio-demo/studio/$projectId/images/$resourceUid"
	>,
) => {
	const Route = createFileRoute(routeId)({
		params: {
			parse: ({ resourceUid }) => ({
				resourceUid: IdKeySchema.parse(resourceUid),
			}),
			stringify: ({ resourceUid }) => ({
				resourceUid: String(resourceUid),
			}),
		},
	});
	return Route;
};
