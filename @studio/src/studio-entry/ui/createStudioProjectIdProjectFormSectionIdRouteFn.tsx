import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";
import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";

export const createStudioProjectIdProjectFormSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/_app/studio/$projectId/project/form/$sectionId"
		| "/studio-demo/studio/$projectId/project/form/$sectionId"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (params.sectionId === "translations")
				throw Route.redirect({
					to: "../../detail/$sectionId",
					params,
					replace: true,
				});
			if (ProjectSectionIds.some((section) => section === params.sectionId)) return;
			throw Route.redirect({
				params: {
					...params,
					sectionId: "general",
				},
				search: true,
				replace: true,
			});
		},
	});
	return Route;
};
