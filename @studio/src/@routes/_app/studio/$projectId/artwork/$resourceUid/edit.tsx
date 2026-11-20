import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/edit")({}).lazy(
	async () => {
		const { createStudioProjectIdArtworkResourceUidEditViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidEditViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/edit")(
			createStudioProjectIdArtworkResourceUidEditViewFn(
				"/_app/studio/$projectId/artwork/$resourceUid/edit",
			),
		);
	},
);
