import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/artwork/$resourceUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdArtworkResourceUidDetailViewFn } = await import(
			"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/artwork/$resourceUid/detail")(
			createStudioProjectIdArtworkResourceUidDetailViewFn(
				"/my/studio/$projectId/artwork/$resourceUid/detail",
			),
		);
	},
);
