import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";

export const createStudioProjectIdProjectFormSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/project/form/$sectionId"
		| "/studio-demo/studio/$projectId/project/form/$sectionId"
	>,
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (params.sectionId === "translations")
				throw redirect({
					from: routeId,
					to: "../../detail/$sectionId",
					params,
					replace: true,
				});
			if (ProjectSectionIds.some((section) => section === params.sectionId)) return;
			throw redirect({
				to: routeId,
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
