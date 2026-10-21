import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn(
	"/studio-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn"
	);
	return createLazyRoute(
		"/studio-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
	)(
		createStudioProjectIdTemplatesTemplateUidDetailSectionIdViewFn(
			"/studio-demo/studio/$projectId/templates/$templateUid/detail/$sectionId",
		),
	);
});
