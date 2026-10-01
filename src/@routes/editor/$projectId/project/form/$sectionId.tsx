import { match } from "ts-pattern";
import { ProjectIntroductionSection } from "~/project-authoring/ui/ProjectIntroductionSection";
import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";

import { ProjectBoardSection } from "~/project-authoring/ui/ProjectBoardSection";
import { ProjectImagesSection } from "~/project-authoring/ui/ProjectImagesSection";
import { ProjectGeneralSection } from "~/project-authoring/ui/ProjectGeneralSection";
import { ProjectSectionIds } from "~/project-authoring/type/ProjectSections";
import { readProjectSectionIdFn } from "~/project-authoring/fn/readProjectSectionIdFn";

export const Route = createFileRoute("/editor/$projectId/project/form/$sectionId")({
	beforeLoad: ({ params }) => {
		if (ProjectSectionIds.some((section) => section === params.sectionId)) return;
		throw redirect({
			to: "/editor/$projectId/project/form/$sectionId",
			params: {
				...params,
				sectionId: "general",
			},
			search: true,
			replace: true,
		});
	},
	component: () => {
		const { sectionId } = getRouteApi("/editor/$projectId/project/form/$sectionId").useParams();
		const { avatar, space } = getRouteApi(
			"/editor/$projectId/project/form/$sectionId",
		).useSearch();
		return match(readProjectSectionIdFn(sectionId))
			.with("introduction", () => {
				return <ProjectIntroductionSection />;
			})
			.with("general", () => {
				return <ProjectGeneralSection />;
			})
			.with("images", () => {
				return <ProjectImagesSection initialAvatarIndex={avatar} />;
			})
			.with("board", () => {
				return (
					<ProjectBoardSection
						key={space}
						initialSpace={space}
					/>
				);
			})
			.exhaustive();
	},
});
