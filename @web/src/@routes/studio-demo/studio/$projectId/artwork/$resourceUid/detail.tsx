import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/artwork/$resourceUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/artwork/$resourceUid/detail")(
		createStudioProjectIdArtworkResourceUidDetailViewFn(
			"/studio-demo/studio/$projectId/artwork/$resourceUid/detail",
		),
	);
});
