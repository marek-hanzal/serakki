import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/artwork/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailDeleteViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/artwork/$resourceUid/detail/delete")(
		createStudioProjectIdArtworkResourceUidDetailDeleteViewFn(
			"/my/studio/$projectId/artwork/$resourceUid/detail/delete",
		),
	);
});
