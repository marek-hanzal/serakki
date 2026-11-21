import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/")({}).lazy(async () => {
	const { StudioArtworkManagerRoute } = await import(
		"~studio/artwork-authoring/ui/StudioArtworkManagerRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/")({
		component: StudioArtworkManagerRoute,
	});
});
