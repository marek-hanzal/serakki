import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidFormRouteFn } from "~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidFormRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidFormRouteFn(
	"/studio-demo/studio/$projectId/templates/$templateUid/form",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidFormViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/templates/$templateUid/form")(
		createStudioProjectIdTemplatesTemplateUidFormViewFn(
			"/studio-demo/studio/$projectId/templates/$templateUid/form",
		),
	);
});
