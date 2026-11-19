import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/artwork/$resourceUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailDeleteViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/artwork/$resourceUid/detail/delete")(
		createStudioProjectIdArtworkResourceUidDetailDeleteViewFn(
			"/studio-demo/studio/$projectId/artwork/$resourceUid/detail/delete",
		),
	);
});
