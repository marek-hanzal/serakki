import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdProjectFormRouteFn } from "~/editor-entry/ui/createStudioProjectIdProjectFormRouteFn";
export const Route = createStudioProjectIdProjectFormRouteFn(
	"/editor-demo/studio/$projectId/project/form",
).lazy(async () => {
	const { StudioProjectIdProjectFormView } = await import(
		"~/editor-entry/ui/StudioProjectIdProjectFormView"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/project/form")(
		StudioProjectIdProjectFormView,
	);
});
