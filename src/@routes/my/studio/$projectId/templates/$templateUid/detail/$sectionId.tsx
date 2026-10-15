import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn(
	"/my/studio/$projectId/templates/$templateUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/templates/$templateUid/detail/$sectionId")(
		createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn(
			"/my/studio/$projectId/templates/$templateUid/detail/$sectionId",
		),
	);
});
