import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/artwork/$resourceUid/detail/usage")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailUsageViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/artwork/$resourceUid/detail/usage")(
		createStudioProjectIdArtworkResourceUidDetailUsageViewFn(
			"/my/studio/$projectId/artwork/$resourceUid/detail/usage",
		),
	);
});
