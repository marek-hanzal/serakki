import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn(
	"/editor-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn"
	);
	return createLazyRoute(
		"/editor-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
	)(
		createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn(
			"/editor-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
		),
	);
});
