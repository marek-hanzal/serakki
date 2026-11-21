import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";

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
		if (ProjectSectionIds.some((section) => section === params.sectionId)) return;
		throw Route.redirect({
			params: {
				...params,
				sectionId: "general",
			},
			replace: true,
		});
	},
}).lazy(async () => {
	const { StudioProjectIdProjectDetailSectionIdView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdProjectDetailSectionIdView"
	);
	return createLazyRoute("/_app/studio/$projectId/project/detail/$sectionId")({
		component: StudioProjectIdProjectDetailSectionIdView,
	});
});
