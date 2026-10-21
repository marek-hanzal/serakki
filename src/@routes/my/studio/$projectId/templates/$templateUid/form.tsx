import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdTemplatesTemplateUidFormRouteFn } from "~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidFormRouteFn";
export const Route = createStudioProjectIdTemplatesTemplateUidFormRouteFn(
	"/my/studio/$projectId/templates/$templateUid/form",
).lazy(async () => {
	const { createStudioProjectIdTemplatesTemplateUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidFormViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/templates/$templateUid/form")(
		createStudioProjectIdTemplatesTemplateUidFormViewFn(
			"/my/studio/$projectId/templates/$templateUid/form",
		),
	);
});
