import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailOverviewViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/artwork/$resourceUid/detail/overview")(
		createStudioProjectIdArtworkResourceUidDetailOverviewViewFn(
			"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/overview",
		),
	);
});
