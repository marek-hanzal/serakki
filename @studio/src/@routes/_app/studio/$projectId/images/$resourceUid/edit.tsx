import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/edit")({}).lazy(
	async () => {
		const { createStudioProjectIdImagesResourceUidEditViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidEditViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/edit")(
			createStudioProjectIdImagesResourceUidEditViewFn(
				"/_app/studio/$projectId/images/$resourceUid/edit",
			),
		);
	},
);
