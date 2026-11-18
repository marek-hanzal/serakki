import { createClientOnlyFn } from "@tanstack/react-start";
import { Outlet, useParams } from "@tanstack/react-router";
import { ProjectFormSession } from "~/project-authoring/ui/ProjectFormSession";
import { readProjectSectionIdFn } from "~/project-authoring/fn/readProjectSectionIdFn";

export const StudioProjectIdProjectFormView = {
	component: createClientOnlyFn(() => {
		const params = useParams({
			strict: false,
		});
		const sectionId = readProjectSectionIdFn(params.sectionId);
		return (
			<ProjectFormSession sectionId={sectionId}>
				<Outlet />
			</ProjectFormSession>
		);
	}),
};
