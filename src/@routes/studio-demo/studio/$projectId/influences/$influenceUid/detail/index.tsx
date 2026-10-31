import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/influences/$influenceUid/detail/",
)({}).lazy(async () => {
	const { createStudioProjectIdInfluencesInfluenceUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdInfluencesInfluenceUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/influences/$influenceUid/detail/")(
		createStudioProjectIdInfluencesInfluenceUidDetailViewFn(
			"/studio-demo/studio/$projectId/influences/$influenceUid",
			"detail",
		),
	);
});
