import { createFileRoute, Outlet, useParams } from "@tanstack/react-router";

import { ProjectDetail } from "~/project-authoring/ui/ProjectDetail";
import { readProjectSectionIdFn } from "~/project-authoring/fn/readProjectSectionIdFn";

export const Route = createFileRoute("/editor/$projectId/project/detail")({
	component: () => {
		const params = useParams({
			strict: false,
		});
		const sectionId = readProjectSectionIdFn(params.sectionId);
		return (
			<ProjectDetail sectionId={sectionId}>
				<Outlet />
			</ProjectDetail>
		);
	},
});
