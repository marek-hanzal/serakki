import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSfxResourceUidSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdSfxResourceUidSectionIdRouteFn";
export const Route = createStudioProjectIdSfxResourceUidSectionIdRouteFn(
	"/my/studio/$projectId/sfx/$resourceUid/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdSfxResourceUidSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdSfxResourceUidSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/sfx/$resourceUid/$sectionId")(
		createStudioProjectIdSfxResourceUidSectionIdViewFn(
			"/my/studio/$projectId/sfx/$resourceUid/$sectionId",
		),
	);
});
