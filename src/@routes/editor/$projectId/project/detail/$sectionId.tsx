import { match } from "ts-pattern";
import { ProjectIntroductionDetail } from "~/project-authoring/ui/ProjectIntroductionDetail";
import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { ProjectBoardDetail } from "~/project-authoring/ui/ProjectBoardDetail";
import { ProjectImagesDetail } from "~/project-authoring/ui/ProjectImagesDetail";
import { ProjectGeneralDetail } from "~/project-authoring/ui/ProjectGeneralDetail";
import { ProjectSectionIds } from "~/project-authoring/type/ProjectSections";
import { readProjectSectionIdFn } from "~/project-authoring/fn/readProjectSectionIdFn";

export const Route = createFileRoute("/editor/$projectId/project/detail/$sectionId")({
	validateSearch: (
		search,
	): {
		readonly space?: number;
	} => ({
		space:
			typeof search.space === "number" &&
			Number.isSafeInteger(search.space) &&
			search.space >= 0
				? search.space
				: undefined,
	}),
	beforeLoad: ({ params }) => {
		if (ProjectSectionIds.some((section) => section === params.sectionId)) return;
		throw redirect({
			to: "/editor/$projectId/project/detail/$sectionId",
			params: {
				...params,
				sectionId: "general",
			},
			replace: true,
		});
	},
	component: () => {
		const { sectionId } = getRouteApi(
			"/editor/$projectId/project/detail/$sectionId",
		).useParams();
		const { space } = getRouteApi("/editor/$projectId/project/detail/$sectionId").useSearch();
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
});
