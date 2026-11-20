import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/")({}).lazy(async () => {
	const { createStudioProjectIdImagesIndexViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesIndexViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/images/")(
		createStudioProjectIdImagesIndexViewFn("/_app/studio/$projectId/images/"),
	);
});
