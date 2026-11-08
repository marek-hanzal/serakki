import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** The native route owns exact Counter identity encoding for all of its detail descendants. */
export const createStudioProjectIdCountersCounterUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/counters/$counterUid"
		| "/my/studio/$projectId/counters/$counterUid"
		| "/studio-demo/studio/$projectId/counters/$counterUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ counterUid }) => ({
				counterUid: Result.getOrThrowWith(
					decodeRouteIdFn(counterUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ counterUid }) => ({
				counterUid: encodeRouteIdFn(counterUid),
			}),
		},
	});
