import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/artwork/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/artwork/$resourceUid/detail")(
		createStudioProjectIdArtworkResourceUidDetailViewFn(
			"/editor-demo/studio/$projectId/artwork/$resourceUid/detail",
		),
	);
});
