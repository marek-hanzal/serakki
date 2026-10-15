import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMusicResourceUidSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdMusicResourceUidSectionIdRouteFn";
export const Route = createStudioProjectIdMusicResourceUidSectionIdRouteFn(
	"/editor-demo/studio/$projectId/music/$resourceUid/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMusicResourceUidSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdMusicResourceUidSectionIdViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/music/$resourceUid/$sectionId")(
		createStudioProjectIdMusicResourceUidSectionIdViewFn(
			"/editor-demo/studio/$projectId/music/$resourceUid/$sectionId",
		),
	);
});
