import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdSpacesSpaceUidFormRouteFn } from "~/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormRouteFn";
export const Route = createStudioProjectIdSpacesSpaceUidFormRouteFn(
	"/my/studio/$projectId/spaces/$spaceUid/form",
).lazy(async () => {
	const { createStudioProjectIdSpacesSpaceUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/spaces/$spaceUid/form")(
		createStudioProjectIdSpacesSpaceUidFormViewFn(
			"/my/studio/$projectId/spaces/$spaceUid/form",
		),
	);
});
