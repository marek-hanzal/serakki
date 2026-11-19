import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/project/$sectionId"
		| "/studio-demo/studio/$projectId/project/$sectionId"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			const sectionId = ProjectSectionIds.some((section) => section === params.sectionId)
				? params.sectionId
				: "general";
			throw redirect({
				from: routeId,
				to: "../detail/$sectionId",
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
