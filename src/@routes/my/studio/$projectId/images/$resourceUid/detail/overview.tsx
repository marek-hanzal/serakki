import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/images/$resourceUid/detail/overview")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailOverviewViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/images/$resourceUid/detail/overview")(
		createStudioProjectIdImagesResourceUidDetailOverviewViewFn(
			"/my/studio/$projectId/images/$resourceUid/detail/overview",
		),
	);
});
