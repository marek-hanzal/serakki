import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/images/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/images/$resourceUid/detail")(
		createStudioProjectIdImagesResourceUidDetailViewFn(
			"/studio-demo/studio/$projectId/images/$resourceUid/detail",
		),
	);
});
