import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { createFileRoute } from "@tanstack/react-router";

/** The native route owns exact Group identity encoding for all of its detail descendants. */
export const createStudioProjectIdGroupsGroupUidRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/groups/$groupUid"
		| "/studio-demo/studio/$projectId/groups/$groupUid"
	>,
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ groupUid }) => ({
				groupUid: IdKeySchema.parse(groupUid),
			}),
			stringify: ({ groupUid }) => ({
				groupUid: String(groupUid),
			}),
		},
	});
