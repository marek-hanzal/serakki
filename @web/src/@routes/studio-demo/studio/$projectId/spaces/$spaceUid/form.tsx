import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSpacesSpaceUidFormRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormRouteFn";
export const Route = createStudioProjectIdSpacesSpaceUidFormRouteFn(
	"/studio-demo/studio/$projectId/spaces/$spaceUid/form",
).lazy(async () => {
	const { createStudioProjectIdSpacesSpaceUidFormViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/spaces/$spaceUid/form")(
		createStudioProjectIdSpacesSpaceUidFormViewFn(
			"/studio-demo/studio/$projectId/spaces/$spaceUid/form",
		),
	);
});
