import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/artwork/$resourceUid/detail/usage",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailUsageViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/artwork/$resourceUid/detail/usage")(
		createStudioProjectIdArtworkResourceUidDetailUsageViewFn(
			"/studio-demo/studio/$projectId/artwork/$resourceUid/detail/usage",
		),
	);
});
