import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectDetailSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdProjectDetailSectionIdRouteFn";
export const Route = createStudioProjectIdProjectDetailSectionIdRouteFn(
	"/editor-demo/studio/$projectId/project/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdProjectDetailSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdProjectDetailSectionIdViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/project/detail/$sectionId")(
		createStudioProjectIdProjectDetailSectionIdViewFn(
			"/editor-demo/studio/$projectId/project/detail/$sectionId",
		),
	);
});
