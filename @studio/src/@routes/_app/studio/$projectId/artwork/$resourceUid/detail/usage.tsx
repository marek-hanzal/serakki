import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/usage")(
	{},
).lazy(async () => {
	const { StudioProjectIdArtworkResourceUidDetailUsageView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdArtworkResourceUidDetailUsageView"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/usage")({
		component: StudioProjectIdArtworkResourceUidDetailUsageView,
	});
});
