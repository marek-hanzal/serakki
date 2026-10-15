import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidFormRouteFn } from "~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidFormRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidFormRouteFn(
	"/desktop/studio/$projectId/templates/$templateUid/form",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidFormViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidFormViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/templates/$templateUid/form")(
		createStudioProjectIdTemplatesTemplateUidFormViewFn(
			"/desktop/studio/$projectId/templates/$templateUid/form",
		),
	);
});
