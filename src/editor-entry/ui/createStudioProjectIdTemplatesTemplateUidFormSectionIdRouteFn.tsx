import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdTemplatesTemplateUidFormSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/templates/$templateUid/form/$sectionId"
		| "/my/studio/$projectId/templates/$templateUid/form/$sectionId"
		| "/editor-demo/studio/$projectId/templates/$templateUid/form/$sectionId",
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (
				[
					"general",
					"board",
				].includes(params.sectionId)
			)
				return;
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/templates/$templateUid/form/$sectionId",
						() =>
							"/my/studio/$projectId/templates/$templateUid/form/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/templates/$templateUid/form/$sectionId",
						() =>
							"/editor-demo/studio/$projectId/templates/$templateUid/form/$sectionId" as const,
					)
					.otherwise(
						() =>
							"/desktop/studio/$projectId/templates/$templateUid/form/$sectionId" as const,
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
