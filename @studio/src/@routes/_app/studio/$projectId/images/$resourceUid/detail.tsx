import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail")({}).lazy(
	async () => {
		const { StudioProjectIdImagesResourceUidDetailView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdImagesResourceUidDetailView"
		);
		return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail")({
			component: StudioProjectIdImagesResourceUidDetailView,
		});
	},
);
