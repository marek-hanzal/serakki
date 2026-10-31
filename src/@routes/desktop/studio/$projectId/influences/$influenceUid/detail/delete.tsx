import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/influences/$influenceUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdInfluencesInfluenceUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdInfluencesInfluenceUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/influences/$influenceUid/detail/delete")(
		createStudioProjectIdInfluencesInfluenceUidDetailViewFn(
			"/desktop/studio/$projectId/influences/$influenceUid",
			"delete",
		),
	);
});
