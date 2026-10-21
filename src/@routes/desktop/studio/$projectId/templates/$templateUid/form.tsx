import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidFormRouteFn } from "~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidFormRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidFormRouteFn(
	"/desktop/studio/$projectId/templates/$templateUid/form",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidFormViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/templates/$templateUid/form")(
		createStudioProjectIdTemplatesTemplateUidFormViewFn(
			"/desktop/studio/$projectId/templates/$templateUid/form",
		),
	);
});
