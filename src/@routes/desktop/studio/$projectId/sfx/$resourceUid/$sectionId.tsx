import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSfxResourceUidSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdSfxResourceUidSectionIdRouteFn";
export const Route = createStudioProjectIdSfxResourceUidSectionIdRouteFn(
	"/desktop/studio/$projectId/sfx/$resourceUid/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdSfxResourceUidSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdSfxResourceUidSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/sfx/$resourceUid/$sectionId")(
		createStudioProjectIdSfxResourceUidSectionIdViewFn(
			"/desktop/studio/$projectId/sfx/$resourceUid/$sectionId",
		),
	);
});
