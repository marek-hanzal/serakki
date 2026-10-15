import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/images/")({}).lazy(
	async () => {
		const { createStudioProjectIdImagesIndexViewFn } = await import(
			"~/editor-entry/ui/createStudioProjectIdImagesIndexViewFn"
		);
		return createLazyRoute("/editor-demo/studio/$projectId/images/")(
			createStudioProjectIdImagesIndexViewFn("/editor-demo/studio/$projectId/images/"),
		);
	},
);
