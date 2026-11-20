import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/_app/studio/$projectId/artwork/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailOverviewViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/overview")(
		createStudioProjectIdArtworkResourceUidDetailOverviewViewFn(
			"/_app/studio/$projectId/artwork/$resourceUid/detail/overview",
		),
	);
});
