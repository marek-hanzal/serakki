import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";

export const Route = createFileRoute("/_app/studio/$projectId/project/form/$sectionId")({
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
}).lazy(async () => {
	const { StudioProjectIdProjectFormSectionIdView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdProjectFormSectionIdView"
	);
	return createLazyRoute("/_app/studio/$projectId/project/form/$sectionId")({
		component: StudioProjectIdProjectFormSectionIdView,
	});
});
