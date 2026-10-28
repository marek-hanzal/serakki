import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId"
		| "/my/studio/$projectId/templates/$templateUid/detail/$sectionId"
		| "/studio-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
) => {
	return createFileRoute(routeId)({
		params: {
			parse: ({ templateUid, sectionId }) => ({
				sectionId,
				templateUid: Result.getOrThrowWith(
					decodeRouteIdFn(templateUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ templateUid, sectionId }) => ({
				sectionId,
				templateUid: encodeRouteIdFn(templateUid),
			}),
		},
		beforeLoad: ({ params }) => {
			if (
				[
					"general",
					"board",
					"atmosphere",
					"delete",
				].includes(params.sectionId)
			)
				return;
			throw redirect({
				to: routeId,
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
};
