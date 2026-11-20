import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/notes")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/notes")(
		createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
			"/_app/studio/$projectId/artwork/$resourceUid/detail/notes",
		),
	);
});
