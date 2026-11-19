import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/artwork/$resourceUid/edit")(
	{},
).lazy(async () => {
	const { createStudioProjectIdArtworkResourceUidEditViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidEditViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/artwork/$resourceUid/edit")(
		createStudioProjectIdArtworkResourceUidEditViewFn(
			"/studio-demo/studio/$projectId/artwork/$resourceUid/edit",
		),
	);
});
