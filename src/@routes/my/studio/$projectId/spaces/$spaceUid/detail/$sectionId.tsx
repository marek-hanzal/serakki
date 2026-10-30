import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn(
	"/my/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/spaces/$spaceUid/detail/$sectionId")(
		createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn(
			"/my/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
		),
	);
});
