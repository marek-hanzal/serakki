import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/")({}).lazy(async () => {
	const { StudioProjectIdArtworkIndexView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdArtworkIndexView"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/")({
		component: StudioProjectIdArtworkIndexView,
	});
});
