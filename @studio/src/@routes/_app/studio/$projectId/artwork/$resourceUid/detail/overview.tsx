import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/_app/studio/$projectId/artwork/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { StudioProjectIdArtworkResourceUidDetailOverviewView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdArtworkResourceUidDetailOverviewView"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/overview")({
		component: StudioProjectIdArtworkResourceUidDetailOverviewView,
	});
});
