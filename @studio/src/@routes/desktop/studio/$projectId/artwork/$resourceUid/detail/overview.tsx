import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/artwork/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailOverviewViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/artwork/$resourceUid/detail/overview")(
		createStudioProjectIdArtworkResourceUidDetailOverviewViewFn(
			"/desktop/studio/$projectId/artwork/$resourceUid/detail/overview",
		),
	);
});
