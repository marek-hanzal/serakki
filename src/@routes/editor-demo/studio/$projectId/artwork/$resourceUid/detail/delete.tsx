import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailDeleteViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/artwork/$resourceUid/detail/delete")(
		createStudioProjectIdArtworkResourceUidDetailDeleteViewFn(
			"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/delete",
		),
	);
});
