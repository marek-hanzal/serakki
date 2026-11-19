import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/artwork/")({}).lazy(async () => {
	const { createStudioProjectIdArtworkIndexViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkIndexViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/artwork/")(
		createStudioProjectIdArtworkIndexViewFn("/desktop/studio/$projectId/artwork/"),
	);
});
