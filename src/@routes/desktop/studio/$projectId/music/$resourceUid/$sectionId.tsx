import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMusicResourceUidSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdMusicResourceUidSectionIdRouteFn";
export const Route = createStudioProjectIdMusicResourceUidSectionIdRouteFn(
	"/desktop/studio/$projectId/music/$resourceUid/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMusicResourceUidSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdMusicResourceUidSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/music/$resourceUid/$sectionId")(
		createStudioProjectIdMusicResourceUidSectionIdViewFn(
			"/desktop/studio/$projectId/music/$resourceUid/$sectionId",
		),
	);
});
