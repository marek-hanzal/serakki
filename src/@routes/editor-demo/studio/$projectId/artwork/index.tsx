import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/artwork/")({}).lazy(
	async () => {
		const { createStudioProjectIdArtworkIndexViewFn } = await import(
			"~/editor-entry/ui/createStudioProjectIdArtworkIndexViewFn"
		);
		return createLazyRoute("/editor-demo/studio/$projectId/artwork/")(
			createStudioProjectIdArtworkIndexViewFn("/editor-demo/studio/$projectId/artwork/"),
		);
	},
);
