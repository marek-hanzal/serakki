import { createFileRoute } from "@tanstack/react-router";
import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";

export const Route = createFileRoute("/_app/studio/$projectId/project/$sectionId")({
	beforeLoad: ({ params }) => {
		const sectionId = ProjectSectionIds.some((section) => section === params.sectionId)
			? params.sectionId
			: "general";
		throw Route.redirect({
			to: "../detail/$sectionId",
			params: {
				projectId: params.projectId,
				sectionId,
			},
			replace: true,
		});
	},
});
