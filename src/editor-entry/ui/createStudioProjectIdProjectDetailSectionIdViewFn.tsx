import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { ProjectIntroductionDetail } from "~/project-authoring/ui/ProjectIntroductionDetail";
import { getRouteApi } from "@tanstack/react-router";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { ProjectBoardDetail } from "~/project-authoring/ui/ProjectBoardDetail";
import { ProjectImagesDetail } from "~/project-authoring/ui/ProjectImagesDetail";
import { ProjectGeneralDetail } from "~/project-authoring/ui/ProjectGeneralDetail";
import { readProjectSectionIdFn } from "~/project-authoring/fn/readProjectSectionIdFn";

export const createStudioProjectIdProjectDetailSectionIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/project/detail/$sectionId"
			| "/my/studio/$projectId/project/detail/$sectionId"
			| "/editor-demo/studio/$projectId/project/detail/$sectionId",
	) => {
		return {
			component: () => {
				const { sectionId } = getRouteApi(routeId).useParams();
				const { space } = getRouteApi(routeId).useSearch();
				const project = useEditorProject();
				return match(readProjectSectionIdFn(sectionId))
					.with("introduction", () => {
						return <ProjectIntroductionDetail project={project} />;
					})
					.with("general", () => {
						return <ProjectGeneralDetail project={project} />;
					})
					.with("images", () => {
						return <ProjectImagesDetail project={project} />;
					})
					.with("board", () => {
						return (
							<ProjectBoardDetail
								key={space}
								project={project}
								initialSpace={space}
							/>
						);
					})
					.exhaustive();
			},
		};
	},
);
