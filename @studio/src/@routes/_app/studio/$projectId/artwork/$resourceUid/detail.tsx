import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail")(
		createStudioProjectIdArtworkResourceUidDetailViewFn(
			"/_app/studio/$projectId/artwork/$resourceUid/detail",
		),
	);
});
