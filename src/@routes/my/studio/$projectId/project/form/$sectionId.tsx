import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectFormSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdProjectFormSectionIdRouteFn";
export const Route = createStudioProjectIdProjectFormSectionIdRouteFn(
	"/my/studio/$projectId/project/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdProjectFormSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdProjectFormSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/project/form/$sectionId")(
		createStudioProjectIdProjectFormSectionIdViewFn(
			"/my/studio/$projectId/project/form/$sectionId",
		),
	);
});
