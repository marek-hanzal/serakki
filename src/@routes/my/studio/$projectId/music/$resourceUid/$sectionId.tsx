import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMusicResourceUidSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdMusicResourceUidSectionIdRouteFn";
export const Route = createStudioProjectIdMusicResourceUidSectionIdRouteFn(
	"/my/studio/$projectId/music/$resourceUid/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMusicResourceUidSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdMusicResourceUidSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/music/$resourceUid/$sectionId")(
		createStudioProjectIdMusicResourceUidSectionIdViewFn(
			"/my/studio/$projectId/music/$resourceUid/$sectionId",
		),
	);
});
