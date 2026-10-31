import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/influences/$influenceUid/form")(
	{},
).lazy(async () => {
	const { createStudioProjectIdInfluencesInfluenceUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdInfluencesInfluenceUidFormViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/influences/$influenceUid/form")(
		createStudioProjectIdInfluencesInfluenceUidFormViewFn(
			"/my/studio/$projectId/influences/$influenceUid",
		),
	);
});
