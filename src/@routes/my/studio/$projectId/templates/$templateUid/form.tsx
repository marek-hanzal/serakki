import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidFormRouteFn } from "~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidFormRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidFormRouteFn(
	"/my/studio/$projectId/templates/$templateUid/form",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidFormViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdTemplatesTemplateUidFormViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/templates/$templateUid/form")(
		createStudioProjectIdTemplatesTemplateUidFormViewFn(
			"/my/studio/$projectId/templates/$templateUid/form",
		),
	);
});
