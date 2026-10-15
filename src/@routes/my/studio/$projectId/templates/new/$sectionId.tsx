import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesNewSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdTemplatesNewSectionIdRouteFn";
export const Route = createStudioProjectIdTemplatesNewSectionIdRouteFn(
	"/my/studio/$projectId/templates/new/$sectionId",
).lazy(async () => {
	const { StudioProjectIdTemplatesNewSectionIdView } = await import(
		"~/editor-entry/ui/StudioProjectIdTemplatesNewSectionIdView"
	);
	return createLazyRoute("/my/studio/$projectId/templates/new/$sectionId")(
		StudioProjectIdTemplatesNewSectionIdView,
	);
});
