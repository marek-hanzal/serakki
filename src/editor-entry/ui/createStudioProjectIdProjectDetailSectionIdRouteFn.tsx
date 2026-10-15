import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProjectSectionIds } from "~/project-authoring/type/ProjectSections";

export const createStudioProjectIdProjectDetailSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/detail/$sectionId"
		| "/my/studio/$projectId/project/detail/$sectionId"
		| "/editor-demo/studio/$projectId/project/detail/$sectionId",
) => {
	return createFileRoute(routeId)({
		validateSearch: (
			search,
		): {
			readonly space?: number;
		} => ({
			space:
				typeof search.space === "number" &&
				Number.isSafeInteger(search.space) &&
				search.space >= 0
					? search.space
					: undefined,
		}),
		beforeLoad: ({ params }) => {
			if (ProjectSectionIds.some((section) => section === params.sectionId)) return;
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/project/detail/$sectionId",
						() => "/my/studio/$projectId/project/detail/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/project/detail/$sectionId",
						() => "/editor-demo/studio/$projectId/project/detail/$sectionId" as const,
					)
					.otherwise(
						() => "/desktop/studio/$projectId/project/detail/$sectionId" as const,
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
