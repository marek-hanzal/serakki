import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** The native route owns exact Atmosphere identity encoding for all of its detail descendants. */
export const createStudioProjectIdAtmospheresAtmosphereUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/atmospheres/$atmosphereUid"
		| "/my/studio/$projectId/atmospheres/$atmosphereUid"
		| "/studio-demo/studio/$projectId/atmospheres/$atmosphereUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ atmosphereUid }) => ({
				atmosphereUid: Result.getOrThrowWith(
					decodeRouteIdFn(atmosphereUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ atmosphereUid }) => ({
				atmosphereUid: encodeRouteIdFn(atmosphereUid),
			}),
		},
	});
