import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/artwork/$resourceUid/edit")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidEditViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdArtworkResourceUidEditViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/artwork/$resourceUid/edit")(
		createStudioProjectIdArtworkResourceUidEditViewFn(
			"/editor-demo/studio/$projectId/artwork/$resourceUid/edit",
		),
	);
});
