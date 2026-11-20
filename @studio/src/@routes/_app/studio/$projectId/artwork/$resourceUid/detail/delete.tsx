import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidDetailDeleteViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/delete")(
		createStudioProjectIdArtworkResourceUidDetailDeleteViewFn(
			"/_app/studio/$projectId/artwork/$resourceUid/detail/delete",
		),
	);
});
