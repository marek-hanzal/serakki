import { Result } from "effect";

import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";

import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioResourceRoute = (
	routeId:
		| "/desktop/studio/$projectId/artwork/$resourceUid"
		| "/my/studio/$projectId/artwork/$resourceUid"
		| "/editor-demo/studio/$projectId/artwork/$resourceUid"
		| "/desktop/studio/$projectId/images/$resourceUid"
		| "/my/studio/$projectId/images/$resourceUid"
		| "/editor-demo/studio/$projectId/images/$resourceUid",
) => {
	const Route = createFileRoute(routeId)({
		params: {
			parse: ({ resourceUid }) => ({
				resourceUid: Result.getOrThrowWith(
					decodeRouteIdFn(resourceUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ resourceUid }) => ({
				resourceUid: encodeRouteIdFn(resourceUid),
			}),
		},
	});
	return Route;
};
