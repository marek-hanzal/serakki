import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectFormRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdProjectFormRouteFn";
export const Route = createStudioProjectIdProjectFormRouteFn(
	"/desktop/studio/$projectId/project/form",
).lazy(async () => {
	const { StudioProjectIdProjectFormView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdProjectFormView"
	);
	return createLazyRoute("/desktop/studio/$projectId/project/form")(
		StudioProjectIdProjectFormView,
	);
});
