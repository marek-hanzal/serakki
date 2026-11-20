import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn(
	"/_app/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/spaces/$spaceUid/detail/$sectionId")(
		createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn(
			"/_app/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
		),
	);
});
