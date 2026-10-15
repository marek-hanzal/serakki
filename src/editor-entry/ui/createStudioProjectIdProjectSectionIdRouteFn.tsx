import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { ProjectSectionIds } from "~/project-authoring/type/ProjectSections";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/$sectionId"
		| "/my/studio/$projectId/project/$sectionId"
		| "/editor-demo/studio/$projectId/project/$sectionId",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			const sectionId = ProjectSectionIds.some((section) => section === params.sectionId)
				? params.sectionId
				: "general";
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/project/$sectionId",
						() => "/my/studio/$projectId/project/detail/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/project/$sectionId",
						() => "/editor-demo/studio/$projectId/project/detail/$sectionId" as const,
					)
					.otherwise(
						() => "/desktop/studio/$projectId/project/detail/$sectionId" as const,
					),
				params: {
					projectId: params.projectId,
					sectionId,
				},
				replace: true,
			});
		},
	});
	return Route;
};
