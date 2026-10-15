import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesNewSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdTemplatesNewSectionIdRouteFn";
export const Route = createStudioProjectIdTemplatesNewSectionIdRouteFn(
	"/editor-demo/studio/$projectId/templates/new/$sectionId",
).lazy(async () => {
	const { StudioProjectIdTemplatesNewSectionIdView } = await import(
		"~/editor-entry/ui/StudioProjectIdTemplatesNewSectionIdView"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/templates/new/$sectionId")(
		StudioProjectIdTemplatesNewSectionIdView,
	);
});
