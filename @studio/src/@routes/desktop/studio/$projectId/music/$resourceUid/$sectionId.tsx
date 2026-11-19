import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMusicResourceUidSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdMusicResourceUidSectionIdRouteFn";
export const Route = createStudioProjectIdMusicResourceUidSectionIdRouteFn(
	"/desktop/studio/$projectId/music/$resourceUid/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMusicResourceUidSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdMusicResourceUidSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/music/$resourceUid/$sectionId")(
		createStudioProjectIdMusicResourceUidSectionIdViewFn(
			"/desktop/studio/$projectId/music/$resourceUid/$sectionId",
		),
	);
});
