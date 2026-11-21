import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { StudioProjectIdArtworkResourceUidDetailView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdArtworkResourceUidDetailView"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail")({
		component: StudioProjectIdArtworkResourceUidDetailView,
	});
});
