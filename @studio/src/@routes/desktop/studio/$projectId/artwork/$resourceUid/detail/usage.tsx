import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/artwork/$resourceUid/detail/usage",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailUsageViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/artwork/$resourceUid/detail/usage")(
		createStudioProjectIdArtworkResourceUidDetailUsageViewFn(
			"/desktop/studio/$projectId/artwork/$resourceUid/detail/usage",
		),
	);
});
