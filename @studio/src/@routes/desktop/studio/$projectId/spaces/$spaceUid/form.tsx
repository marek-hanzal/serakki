import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSpacesSpaceUidFormRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormRouteFn";
export const Route = createStudioProjectIdSpacesSpaceUidFormRouteFn(
	"/desktop/studio/$projectId/spaces/$spaceUid/form",
).lazy(async () => {
	const { createStudioProjectIdSpacesSpaceUidFormViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/spaces/$spaceUid/form")(
		createStudioProjectIdSpacesSpaceUidFormViewFn(
			"/desktop/studio/$projectId/spaces/$spaceUid/form",
		),
	);
});
