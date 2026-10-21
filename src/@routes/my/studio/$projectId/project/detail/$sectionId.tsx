import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectDetailSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdProjectDetailSectionIdRouteFn";
export const Route = createStudioProjectIdProjectDetailSectionIdRouteFn(
	"/my/studio/$projectId/project/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdProjectDetailSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdProjectDetailSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/project/detail/$sectionId")(
		createStudioProjectIdProjectDetailSectionIdViewFn(
			"/my/studio/$projectId/project/detail/$sectionId",
		),
	);
});
