import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/edit")({}).lazy(
	async () => {
		const { StudioProjectIdArtworkResourceUidEditView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdArtworkResourceUidEditView"
		);
		return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/edit")({
			component: StudioProjectIdArtworkResourceUidEditView,
		});
	},
);
