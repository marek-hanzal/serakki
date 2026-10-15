import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/artwork/$resourceUid/detail/notes",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/artwork/$resourceUid/detail/notes")(
		createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
			"/desktop/studio/$projectId/artwork/$resourceUid/detail/notes",
		),
	);
});
