import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/influences/$influenceUid/detail/")(
	{},
).lazy(async () => {
	const { createStudioProjectIdInfluencesInfluenceUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdInfluencesInfluenceUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/influences/$influenceUid/detail/")(
		createStudioProjectIdInfluencesInfluenceUidDetailViewFn(
			"/desktop/studio/$projectId/influences/$influenceUid",
			"detail",
		),
	);
});
