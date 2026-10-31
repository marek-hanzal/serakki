import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/influences/$influenceUid/detail/")(
	{},
).lazy(async () => {
	const { createStudioProjectIdInfluencesInfluenceUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdInfluencesInfluenceUidDetailViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/influences/$influenceUid/detail/")(
		createStudioProjectIdInfluencesInfluenceUidDetailViewFn(
			"/my/studio/$projectId/influences/$influenceUid",
			"detail",
		),
	);
});
