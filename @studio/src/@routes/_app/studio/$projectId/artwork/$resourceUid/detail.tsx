import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { StudioArtworkDetailRoute } = await import(
		"~studio/artwork-authoring/ui/StudioArtworkDetailRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail")({
		component: StudioArtworkDetailRoute,
	});
});
