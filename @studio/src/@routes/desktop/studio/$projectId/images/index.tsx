import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/images/")({}).lazy(async () => {
	const { createStudioProjectIdImagesIndexViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesIndexViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/images/")(
		createStudioProjectIdImagesIndexViewFn("/desktop/studio/$projectId/images/"),
	);
});
