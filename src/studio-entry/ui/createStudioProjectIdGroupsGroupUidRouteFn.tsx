import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** The native route owns exact Group identity encoding for all of its detail descendants. */
export const createStudioProjectIdGroupsGroupUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/groups/$groupUid"
		| "/studio-demo/studio/$projectId/groups/$groupUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ groupUid }) => ({
				groupUid: Result.getOrThrowWith(
					decodeRouteIdFn(groupUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ groupUid }) => ({
				groupUid: encodeRouteIdFn(groupUid),
			}),
		},
	});
