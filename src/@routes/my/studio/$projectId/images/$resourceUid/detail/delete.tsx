import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/images/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailDeleteViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/images/$resourceUid/detail/delete")(
		createStudioProjectIdImagesResourceUidDetailDeleteViewFn(
			"/my/studio/$projectId/images/$resourceUid/detail/delete",
		),
	);
});
