import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/artwork/$resourceUid/detail/notes")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/artwork/$resourceUid/detail/notes")(
		createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
			"/my/studio/$projectId/artwork/$resourceUid/detail/notes",
		),
	);
});
