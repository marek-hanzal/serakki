import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/artwork/$resourceUid/edit")({}).lazy(
	async () => {
		const { createStudioProjectIdArtworkResourceUidEditViewFn } = await import(
			"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidEditViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/artwork/$resourceUid/edit")(
			createStudioProjectIdArtworkResourceUidEditViewFn(
				"/my/studio/$projectId/artwork/$resourceUid/edit",
			),
		);
	},
);
