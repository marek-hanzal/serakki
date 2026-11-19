import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/artwork/")({}).lazy(
	async () => {
		const { createStudioProjectIdArtworkIndexViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdArtworkIndexViewFn"
		);
		return createLazyRoute("/studio-demo/studio/$projectId/artwork/")(
			createStudioProjectIdArtworkIndexViewFn("/studio-demo/studio/$projectId/artwork/"),
		);
	},
);
