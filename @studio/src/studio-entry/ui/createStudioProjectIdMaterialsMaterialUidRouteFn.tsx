import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { createFileRoute } from "@tanstack/react-router";

/** The native route owns exact Material identity encoding for all of its detail descendants. */
export const createStudioProjectIdMaterialsMaterialUidRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/materials/$materialUid"
		| "/studio-demo/studio/$projectId/materials/$materialUid"
	>,
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ materialUid }) => ({
				materialUid: IdKeySchema.parse(materialUid),
			}),
			stringify: ({ materialUid }) => ({
				materialUid: String(materialUid),
			}),
		},
	});
