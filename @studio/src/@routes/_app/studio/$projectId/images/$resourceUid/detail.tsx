import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdImagesResourceUidDetailViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail")(
			createStudioProjectIdImagesResourceUidDetailViewFn(
				"/_app/studio/$projectId/images/$resourceUid/detail",
			),
		);
	},
);
