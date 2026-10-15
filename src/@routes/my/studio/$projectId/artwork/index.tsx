import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/artwork/")({}).lazy(async () => {
	const { createStudioProjectIdArtworkIndexViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkIndexViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/artwork/")(
		createStudioProjectIdArtworkIndexViewFn("/my/studio/$projectId/artwork/"),
	);
});
