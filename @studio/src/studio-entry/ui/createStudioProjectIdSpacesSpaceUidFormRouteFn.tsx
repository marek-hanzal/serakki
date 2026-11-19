import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdSpacesSpaceUidFormRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/spaces/$spaceUid/form"
		| "/studio-demo/studio/$projectId/spaces/$spaceUid/form"
	>,
) => {
	return createFileRoute(routeId)({
		params: {
			parse: ({ spaceUid }) => ({
				spaceUid: IdKeySchema.parse(spaceUid),
			}),
			stringify: ({ spaceUid }) => ({
				spaceUid: String(spaceUid),
			}),
		},
	});
};
