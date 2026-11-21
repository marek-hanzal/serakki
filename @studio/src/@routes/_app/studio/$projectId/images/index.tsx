import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/")({}).lazy(async () => {
	const { StudioProjectIdImagesIndexView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdImagesIndexView"
	);
	return createLazyRoute("/_app/studio/$projectId/images/")({
		component: StudioProjectIdImagesIndexView,
	});
});
