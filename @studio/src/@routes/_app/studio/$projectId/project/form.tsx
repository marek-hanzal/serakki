import { createFileRoute, createLazyRoute, Outlet, useParams } from "@tanstack/react-router";
import { readProjectSectionIdFn } from "~studio/project-authoring/fn/readProjectSectionIdFn";
import { IdSchema } from "~/game-value/schema/IdSchema";

interface StudioProjectFormSearch {
	readonly space?: number;
}

export const Route = createFileRoute("/_app/studio/$projectId/project/form")({
	validateSearch: (search): StudioProjectFormSearch => {
		const space = IdSchema.safeParse(search.space).data;
		return {
			...(space !== undefined
				? {
						space,
					}
				: {}),
		};
	},
}).lazy(async () => {
	const { ProjectFormSession } = await import("~studio/project-authoring/ui/ProjectFormSession");
	return createLazyRoute("/_app/studio/$projectId/project/form")({
		component: () => {
			const params = useParams({
				strict: false,
			});
			return (
				<ProjectFormSession sectionId={readProjectSectionIdFn(params.sectionId)}>
					<Outlet />
				</ProjectFormSession>
			);
		},
	});
});
