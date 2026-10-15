import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/images/$resourceUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdImagesResourceUidDetailViewFn } = await import(
			"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/images/$resourceUid/detail")(
			createStudioProjectIdImagesResourceUidDetailViewFn(
				"/my/studio/$projectId/images/$resourceUid/detail",
			),
		);
	},
);
