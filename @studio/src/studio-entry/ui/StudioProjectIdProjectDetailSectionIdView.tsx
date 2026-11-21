import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { ProjectIntroductionDetail } from "~studio/project-authoring/ui/ProjectIntroductionDetail";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { ProjectBoardDetail } from "~studio/project-authoring/ui/ProjectBoardDetail";
import { ProjectImagesDetail } from "~studio/project-authoring/ui/ProjectImagesDetail";
import { ProjectTranslations } from "~studio/project-authoring/ui/ProjectTranslations";
import { ProjectGeneralDetail } from "~studio/project-authoring/ui/ProjectGeneralDetail";
import { readProjectSectionIdFn } from "~studio/project-authoring/fn/readProjectSectionIdFn";

const route = getRouteApi("/_app/studio/$projectId/project/detail/$sectionId");

export const StudioProjectIdProjectDetailSectionIdView = createClientOnlyFn(() => {
	const { sectionId } = route.useParams();
	const { space } = route.useSearch();
	const project = useStudioProject();
	return match(readProjectSectionIdFn(sectionId))
		.with("introduction", () => {
			return <ProjectIntroductionDetail project={project} />;
		})
		.with("translations", () => <ProjectTranslations project={project} />)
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
});
