import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/influences/$influenceUid/form")(
	{},
).lazy(async () => {
	const { createStudioProjectIdInfluencesInfluenceUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdInfluencesInfluenceUidFormViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/influences/$influenceUid/form")(
		createStudioProjectIdInfluencesInfluenceUidFormViewFn(
			"/desktop/studio/$projectId/influences/$influenceUid",
		),
	);
});
