import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** The native route owns exact Condition identity encoding for all of its detail descendants. */
export const createStudioProjectIdConditionsConditionUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/conditions/$conditionUid"
		| "/my/studio/$projectId/conditions/$conditionUid"
		| "/studio-demo/studio/$projectId/conditions/$conditionUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ conditionUid }) => ({
				conditionUid: Result.getOrThrowWith(
					decodeRouteIdFn(conditionUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ conditionUid }) => ({
				conditionUid: encodeRouteIdFn(conditionUid),
			}),
		},
	});
