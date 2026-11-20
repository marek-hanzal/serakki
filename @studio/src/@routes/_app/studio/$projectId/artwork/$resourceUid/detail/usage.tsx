import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/usage")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailUsageViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/usage")(
		createStudioProjectIdArtworkResourceUidDetailUsageViewFn(
			"/_app/studio/$projectId/artwork/$resourceUid/detail/usage",
		),
	);
});
