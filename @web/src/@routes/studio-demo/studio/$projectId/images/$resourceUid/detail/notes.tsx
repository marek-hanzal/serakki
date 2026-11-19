import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/images/$resourceUid/detail/notes",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailNotesViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/images/$resourceUid/detail/notes")(
		createStudioProjectIdImagesResourceUidDetailNotesViewFn(
			"/studio-demo/studio/$projectId/images/$resourceUid/detail/notes",
		),
	);
});
