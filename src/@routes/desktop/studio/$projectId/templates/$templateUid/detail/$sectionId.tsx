import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn(
	"/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId")(
		createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn(
			"/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId",
		),
	);
});
