import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/usage",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailUsageViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/artwork/$resourceUid/detail/usage")(
		createStudioProjectIdArtworkResourceUidDetailUsageViewFn(
			"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/usage",
		),
	);
});
