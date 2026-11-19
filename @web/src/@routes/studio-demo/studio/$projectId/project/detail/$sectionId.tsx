import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectDetailSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdProjectDetailSectionIdRouteFn";
export const Route = createStudioProjectIdProjectDetailSectionIdRouteFn(
	"/studio-demo/studio/$projectId/project/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdProjectDetailSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdProjectDetailSectionIdViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/project/detail/$sectionId")(
		createStudioProjectIdProjectDetailSectionIdViewFn(
			"/studio-demo/studio/$projectId/project/detail/$sectionId",
		),
	);
});
