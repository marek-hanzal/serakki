import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { StudioProjectIdArtworkResourceUidDetailDeleteView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdArtworkResourceUidDetailDeleteView"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/delete")({
		component: StudioProjectIdArtworkResourceUidDetailDeleteView,
	});
});
