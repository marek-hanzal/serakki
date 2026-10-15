import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectFormSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdProjectFormSectionIdRouteFn";
export const Route = createStudioProjectIdProjectFormSectionIdRouteFn(
	"/desktop/studio/$projectId/project/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdProjectFormSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdProjectFormSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/project/form/$sectionId")(
		createStudioProjectIdProjectFormSectionIdViewFn(
			"/desktop/studio/$projectId/project/form/$sectionId",
		),
	);
});
