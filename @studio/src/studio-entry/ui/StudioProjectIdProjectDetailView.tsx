import { createClientOnlyFn } from "@tanstack/react-start";
import { Outlet, useParams } from "@tanstack/react-router";
import { ProjectDetail } from "~studio/project-authoring/ui/ProjectDetail";
import { readProjectSectionIdFn } from "~studio/project-authoring/fn/readProjectSectionIdFn";

export const StudioProjectIdProjectDetailView = {
	component: createClientOnlyFn(() => {
		const params = useParams({
			strict: false,
		});
		const sectionId = readProjectSectionIdFn(params.sectionId);
		return (
			<ProjectDetail sectionId={sectionId}>
				<Outlet />
			</ProjectDetail>
		);
	}),
};
