import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { createFileRoute } from "@tanstack/react-router";

/** The native route owns exact Counter identity encoding for all of its detail descendants. */
export const createStudioProjectIdCountersCounterUidRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/counters/$counterUid"
		| "/studio-demo/studio/$projectId/counters/$counterUid"
	>,
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ counterUid }) => ({
				counterUid: IdKeySchema.parse(counterUid),
			}),
			stringify: ({ counterUid }) => ({
				counterUid: String(counterUid),
			}),
		},
	});
