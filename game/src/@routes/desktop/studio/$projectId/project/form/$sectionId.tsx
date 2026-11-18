import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectFormSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdProjectFormSectionIdRouteFn";
export const Route = createStudioProjectIdProjectFormSectionIdRouteFn(
	"/desktop/studio/$projectId/project/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdProjectFormSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdProjectFormSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/project/form/$sectionId")(
		createStudioProjectIdProjectFormSectionIdViewFn(
			"/desktop/studio/$projectId/project/form/$sectionId",
		),
	);
});
