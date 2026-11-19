import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/images/$resourceUid/edit")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidEditViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidEditViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/images/$resourceUid/edit")(
		createStudioProjectIdImagesResourceUidEditViewFn(
			"/desktop/studio/$projectId/images/$resourceUid/edit",
		),
	);
});
