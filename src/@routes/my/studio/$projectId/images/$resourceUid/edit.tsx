import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/images/$resourceUid/edit")({}).lazy(
	async () => {
		const { createStudioProjectIdImagesResourceUidEditViewFn } = await import(
			"~/editor-entry/ui/createStudioProjectIdImagesResourceUidEditViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/images/$resourceUid/edit")(
			createStudioProjectIdImagesResourceUidEditViewFn(
				"/my/studio/$projectId/images/$resourceUid/edit",
			),
		);
	},
);
