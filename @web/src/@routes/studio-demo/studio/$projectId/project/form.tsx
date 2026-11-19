import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectFormRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdProjectFormRouteFn";
export const Route = createStudioProjectIdProjectFormRouteFn(
	"/studio-demo/studio/$projectId/project/form",
).lazy(async () => {
	const { StudioProjectIdProjectFormView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdProjectFormView"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/project/form")(
		StudioProjectIdProjectFormView,
	);
});
