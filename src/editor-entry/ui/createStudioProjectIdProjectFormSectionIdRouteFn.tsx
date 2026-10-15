import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProjectSectionIds } from "~/project-authoring/type/ProjectSections";

export const createStudioProjectIdProjectFormSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/form/$sectionId"
		| "/my/studio/$projectId/project/form/$sectionId"
		| "/editor-demo/studio/$projectId/project/form/$sectionId",
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (ProjectSectionIds.some((section) => section === params.sectionId)) return;
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/project/form/$sectionId",
						() => "/my/studio/$projectId/project/form/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/project/form/$sectionId",
						() => "/editor-demo/studio/$projectId/project/form/$sectionId" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/project/form/$sectionId" as const),
				params: {
					...params,
					sectionId: "general",
				},
				search: true,
				replace: true,
			});
		},
	});
};
