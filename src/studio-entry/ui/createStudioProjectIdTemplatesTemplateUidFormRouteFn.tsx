import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdTemplatesTemplateUidFormRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/templates/$templateUid/form"
		| "/my/studio/$projectId/templates/$templateUid/form"
		| "/studio-demo/studio/$projectId/templates/$templateUid/form",
) => {
	return createFileRoute(routeId)({
		params: {
			parse: ({ templateUid }) => ({
				templateUid: Result.getOrThrowWith(
					decodeRouteIdFn(templateUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ templateUid }) => ({
				templateUid: encodeRouteIdFn(templateUid),
			}),
		},
	});
};
