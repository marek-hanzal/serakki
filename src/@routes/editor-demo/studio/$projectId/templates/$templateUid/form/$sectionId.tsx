import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidFormSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidFormSectionIdRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidFormSectionIdRouteFn(
	"/editor-demo/studio/$projectId/templates/$templateUid/form/$sectionId",
).lazy(async () => {
	const { StudioProjectIdTemplatesTemplateUidFormSectionIdView } = await import(
		"~/editor-entry/ui/StudioProjectIdTemplatesTemplateUidFormSectionIdView"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/templates/$templateUid/form/$sectionId")(
		StudioProjectIdTemplatesTemplateUidFormSectionIdView,
	);
});
