import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/images/")({}).lazy(
	async () => {
		const { createStudioProjectIdImagesIndexViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdImagesIndexViewFn"
		);
		return createLazyRoute("/studio-demo/studio/$projectId/images/")(
			createStudioProjectIdImagesIndexViewFn("/studio-demo/studio/$projectId/images/"),
		);
	},
);
