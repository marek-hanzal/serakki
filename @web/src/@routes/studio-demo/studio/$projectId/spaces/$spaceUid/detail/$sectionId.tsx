import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn(
	"/studio-demo/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/spaces/$spaceUid/detail/$sectionId")(
		createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn(
			"/studio-demo/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
		),
	);
});
