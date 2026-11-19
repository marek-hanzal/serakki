import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/artwork/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/artwork/$resourceUid/detail")(
		createStudioProjectIdArtworkResourceUidDetailViewFn(
			"/desktop/studio/$projectId/artwork/$resourceUid/detail",
		),
	);
});
