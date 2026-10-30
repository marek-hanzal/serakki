import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** The native route owns exact Material identity encoding for all of its detail descendants. */
export const createStudioProjectIdMaterialsMaterialUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/materials/$materialUid"
		| "/my/studio/$projectId/materials/$materialUid"
		| "/studio-demo/studio/$projectId/materials/$materialUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ materialUid }) => ({
				materialUid: Result.getOrThrowWith(
					decodeRouteIdFn(materialUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ materialUid }) => ({
				materialUid: encodeRouteIdFn(materialUid),
			}),
		},
	});
