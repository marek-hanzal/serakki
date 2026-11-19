import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/images/$resourceUid/detail/notes")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailNotesViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/images/$resourceUid/detail/notes")(
		createStudioProjectIdImagesResourceUidDetailNotesViewFn(
			"/desktop/studio/$projectId/images/$resourceUid/detail/notes",
		),
	);
});
