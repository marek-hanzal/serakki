import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";

export const Route = createFileRoute("/_app/studio/$projectId/project/form/$sectionId")({
	beforeLoad: ({ params }) => {
		if (params.sectionId === "translations")
			throw Route.redirect({
				to: "../../detail/$sectionId",
				params,
				replace: true,
			});
		if (ProjectSections.some((section) => section.id === params.sectionId)) return;
		throw Route.redirect({
			params: {
				...params,
				sectionId: "general",
			},
			search: true,
			replace: true,
		});
	},
}).lazy(async () => {
	const { ProjectFormSectionRoute } = await import(
		"~studio/project-authoring/ui/ProjectFormSectionRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/project/form/$sectionId")({
		component: ProjectFormSectionRoute,
	});
});
