import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/artwork/$resourceUid/detail/notes",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/artwork/$resourceUid/detail/notes")(
		createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
			"/studio-demo/studio/$projectId/artwork/$resourceUid/detail/notes",
		),
	);
});
