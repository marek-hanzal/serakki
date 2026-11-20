import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/")({}).lazy(async () => {
	const { createStudioProjectIdArtworkIndexViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkIndexViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/")(
		createStudioProjectIdArtworkIndexViewFn("/_app/studio/$projectId/artwork/"),
	);
});
