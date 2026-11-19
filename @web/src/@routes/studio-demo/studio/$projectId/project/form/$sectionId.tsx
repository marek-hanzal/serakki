import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectFormSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdProjectFormSectionIdRouteFn";
export const Route = createStudioProjectIdProjectFormSectionIdRouteFn(
	"/studio-demo/studio/$projectId/project/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdProjectFormSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdProjectFormSectionIdViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/project/form/$sectionId")(
		createStudioProjectIdProjectFormSectionIdViewFn(
			"/studio-demo/studio/$projectId/project/form/$sectionId",
		),
	);
});
