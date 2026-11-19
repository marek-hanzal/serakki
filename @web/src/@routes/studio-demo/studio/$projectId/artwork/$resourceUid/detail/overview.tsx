import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/artwork/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailOverviewViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/artwork/$resourceUid/detail/overview")(
		createStudioProjectIdArtworkResourceUidDetailOverviewViewFn(
			"/studio-demo/studio/$projectId/artwork/$resourceUid/detail/overview",
		),
	);
});
