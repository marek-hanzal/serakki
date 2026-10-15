import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/images/")({}).lazy(async () => {
	const { createStudioProjectIdImagesIndexViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesIndexViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/images/")(
		createStudioProjectIdImagesIndexViewFn("/my/studio/$projectId/images/"),
	);
});
