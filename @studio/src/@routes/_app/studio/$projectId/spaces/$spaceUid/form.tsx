import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSpacesSpaceUidFormRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormRouteFn";
export const Route = createStudioProjectIdSpacesSpaceUidFormRouteFn(
	"/_app/studio/$projectId/spaces/$spaceUid/form",
).lazy(async () => {
	const { createStudioProjectIdSpacesSpaceUidFormViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/spaces/$spaceUid/form")(
		createStudioProjectIdSpacesSpaceUidFormViewFn(
			"/_app/studio/$projectId/spaces/$spaceUid/form",
		),
	);
});
