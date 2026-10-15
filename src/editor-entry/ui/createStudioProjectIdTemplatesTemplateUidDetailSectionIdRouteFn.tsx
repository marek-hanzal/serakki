import { match } from "ts-pattern";
import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId"
		| "/my/studio/$projectId/templates/$templateUid/detail/$sectionId"
		| "/editor-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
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
					"delete",
				].includes(params.sectionId)
			)
				return;
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/templates/$templateUid/detail/$sectionId",
						() =>
							"/my/studio/$projectId/templates/$templateUid/detail/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
						() =>
							"/editor-demo/studio/$projectId/templates/$templateUid/detail/$sectionId" as const,
					)
					.otherwise(
						() =>
							"/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId" as const,
					),
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
};
