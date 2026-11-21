import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/edit")({}).lazy(
	async () => {
		const { StudioProjectIdImagesResourceUidEditView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdImagesResourceUidEditView"
		);
		return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/edit")({
			component: StudioProjectIdImagesResourceUidEditView,
		});
	},
);
