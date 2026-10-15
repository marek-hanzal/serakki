import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/editor-demo/studio/$projectId/images/$resourceUid/detail/notes",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailNotesViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/images/$resourceUid/detail/notes")(
		createStudioProjectIdImagesResourceUidDetailNotesViewFn(
			"/editor-demo/studio/$projectId/images/$resourceUid/detail/notes",
		),
	);
});
