import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/notes")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailNotesViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/notes")(
		createStudioProjectIdImagesResourceUidDetailNotesViewFn(
			"/_app/studio/$projectId/images/$resourceUid/detail/notes",
		),
	);
});
