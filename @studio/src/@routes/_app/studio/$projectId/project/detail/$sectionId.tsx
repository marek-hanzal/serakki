import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";

export const Route = createFileRoute("/_app/studio/$projectId/project/detail/$sectionId")({
	validateSearch: (
		search,
	): {
		readonly space?: string;
	} => ({
		space:
			typeof search.space === "string" && search.space.length > 0 ? search.space : undefined,
	}),
	beforeLoad: ({ params }) => {
		if (ProjectSections.some((section) => section.id === params.sectionId)) return;
		throw Route.redirect({
			params: {
				...params,
				sectionId: "general",
			},
			replace: true,
		});
	},
}).lazy(async () => {
	const { ProjectDetailSectionRoute } = await import(
		"~studio/project-authoring/ui/ProjectDetailSectionRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/project/detail/$sectionId")({
		component: ProjectDetailSectionRoute,
	});
});
