import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSfxResourceUidSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdSfxResourceUidSectionIdRouteFn";
export const Route = createStudioProjectIdSfxResourceUidSectionIdRouteFn(
	"/studio-demo/studio/$projectId/sfx/$resourceUid/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdSfxResourceUidSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdSfxResourceUidSectionIdViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/sfx/$resourceUid/$sectionId")(
		createStudioProjectIdSfxResourceUidSectionIdViewFn(
			"/studio-demo/studio/$projectId/sfx/$resourceUid/$sectionId",
		),
	);
});
