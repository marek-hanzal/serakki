import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/images/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/images/$resourceUid/detail")(
		createStudioProjectIdImagesResourceUidDetailViewFn(
			"/desktop/studio/$projectId/images/$resourceUid/detail",
		),
	);
});
