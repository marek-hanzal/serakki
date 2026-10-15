import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/images/$resourceUid/detail/notes")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailNotesViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/images/$resourceUid/detail/notes")(
		createStudioProjectIdImagesResourceUidDetailNotesViewFn(
			"/my/studio/$projectId/images/$resourceUid/detail/notes",
		),
	);
});
