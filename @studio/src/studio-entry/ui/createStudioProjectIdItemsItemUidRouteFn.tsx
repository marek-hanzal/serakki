import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdItemsItemUidRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/items/$itemUid"
		| "/studio-demo/studio/$projectId/items/$itemUid"
	>,
) => {
	const Route = createFileRoute(routeId)({
		params: {
			parse: ({ itemUid }) => ({
				itemUid: IdKeySchema.parse(itemUid),
			}),
			stringify: ({ itemUid }) => ({
				itemUid: String(itemUid),
			}),
		},
	});
	return Route;
};
