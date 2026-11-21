import { createFileRoute, createLazyRoute, Outlet, useParams } from "@tanstack/react-router";
import { readProjectSectionIdFn } from "~studio/project-authoring/fn/readProjectSectionIdFn";
export const Route = createFileRoute("/_app/studio/$projectId/project/detail")({}).lazy(
	async () => {
		const { ProjectDetail } = await import("~studio/project-authoring/ui/ProjectDetail");
		return createLazyRoute("/_app/studio/$projectId/project/detail")({
			component: () => {
				const params = useParams({
					strict: false,
				});
				return (
					<ProjectDetail sectionId={readProjectSectionIdFn(params.sectionId)}>
						<Outlet />
					</ProjectDetail>
				);
			},
		});
	},
);
