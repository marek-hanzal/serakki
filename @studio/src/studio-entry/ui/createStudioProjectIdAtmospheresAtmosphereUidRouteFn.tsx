import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { createFileRoute } from "@tanstack/react-router";

/** The native route owns exact Atmosphere identity encoding for all of its detail descendants. */
export const createStudioProjectIdAtmospheresAtmosphereUidRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/atmospheres/$atmosphereUid"
		| "/studio-demo/studio/$projectId/atmospheres/$atmosphereUid"
	>,
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ atmosphereUid }) => ({
				atmosphereUid: IdKeySchema.parse(atmosphereUid),
			}),
			stringify: ({ atmosphereUid }) => ({
				atmosphereUid: String(atmosphereUid),
			}),
		},
	});
