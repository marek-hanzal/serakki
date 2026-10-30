import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** The native route owns exact Influence identity encoding for all of its detail descendants. */
export const createStudioProjectIdInfluencesInfluenceUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/influences/$influenceUid"
		| "/my/studio/$projectId/influences/$influenceUid"
		| "/studio-demo/studio/$projectId/influences/$influenceUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ influenceUid }) => ({
				influenceUid: Result.getOrThrowWith(
					decodeRouteIdFn(influenceUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ influenceUid }) => ({
				influenceUid: encodeRouteIdFn(influenceUid),
			}),
		},
	});
