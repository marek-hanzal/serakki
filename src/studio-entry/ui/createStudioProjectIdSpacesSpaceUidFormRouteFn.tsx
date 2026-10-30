import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdSpacesSpaceUidFormRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/spaces/$spaceUid/form"
		| "/my/studio/$projectId/spaces/$spaceUid/form"
		| "/studio-demo/studio/$projectId/spaces/$spaceUid/form",
) => {
	return createFileRoute(routeId)({
		params: {
			parse: ({ spaceUid }) => ({
				spaceUid: Result.getOrThrowWith(
					decodeRouteIdFn(spaceUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ spaceUid }) => ({
				spaceUid: encodeRouteIdFn(spaceUid),
			}),
		},
	});
};
