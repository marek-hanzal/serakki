import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/overview")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailOverviewViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/overview")(
		createStudioProjectIdImagesResourceUidDetailOverviewViewFn(
			"/_app/studio/$projectId/images/$resourceUid/detail/overview",
		),
	);
});
