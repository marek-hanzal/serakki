import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/images/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/images/$resourceUid/detail")(
		createStudioProjectIdImagesResourceUidDetailViewFn(
			"/editor-demo/studio/$projectId/images/$resourceUid/detail",
		),
	);
});
