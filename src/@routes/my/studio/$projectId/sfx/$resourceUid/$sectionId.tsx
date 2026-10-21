import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSfxResourceUidSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdSfxResourceUidSectionIdRouteFn";
export const Route = createStudioProjectIdSfxResourceUidSectionIdRouteFn(
	"/my/studio/$projectId/sfx/$resourceUid/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdSfxResourceUidSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdSfxResourceUidSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/sfx/$resourceUid/$sectionId")(
		createStudioProjectIdSfxResourceUidSectionIdViewFn(
			"/my/studio/$projectId/sfx/$resourceUid/$sectionId",
		),
	);
});
