import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/my/studio/$projectId/influences/$influenceUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdInfluencesInfluenceUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdInfluencesInfluenceUidDetailViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/influences/$influenceUid/detail/delete")(
		createStudioProjectIdInfluencesInfluenceUidDetailViewFn(
			"/my/studio/$projectId/influences/$influenceUid",
			"delete",
		),
	);
});
