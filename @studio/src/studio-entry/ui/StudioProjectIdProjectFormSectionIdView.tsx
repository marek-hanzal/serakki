import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { ProjectIntroductionSection } from "~studio/project-authoring/ui/ProjectIntroductionSection";
import { getRouteApi } from "@tanstack/react-router";
import { ProjectBoardSection } from "~studio/project-authoring/ui/ProjectBoardSection";
import { ProjectImagesSection } from "~studio/project-authoring/ui/ProjectImagesSection";
import { ProjectGeneralSection } from "~studio/project-authoring/ui/ProjectGeneralSection";
import { readProjectSectionIdFn } from "~studio/project-authoring/fn/readProjectSectionIdFn";

const route = getRouteApi("/_app/studio/$projectId/project/form/$sectionId");

export const StudioProjectIdProjectFormSectionIdView = createClientOnlyFn(() => {
	const { sectionId } = route.useParams();
	const { space } = route.useSearch();
	return match(readProjectSectionIdFn(sectionId))
		.with("translations", () => null)
		.with("introduction", () => {
			return <ProjectIntroductionSection />;
		})
		.with("general", () => {
			return <ProjectGeneralSection />;
		})
		.with("images", () => {
			return <ProjectImagesSection />;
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
});
