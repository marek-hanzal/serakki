import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdTemplatesNewSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/templates/new/$sectionId"
		| "/my/studio/$projectId/templates/new/$sectionId"
		| "/editor-demo/studio/$projectId/templates/new/$sectionId",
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
						"/my/studio/$projectId/templates/new/$sectionId",
						() => "/my/studio/$projectId/templates/new/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/templates/new/$sectionId",
						() => "/editor-demo/studio/$projectId/templates/new/$sectionId" as const,
					)
					.otherwise(
						() => "/desktop/studio/$projectId/templates/new/$sectionId" as const,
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
