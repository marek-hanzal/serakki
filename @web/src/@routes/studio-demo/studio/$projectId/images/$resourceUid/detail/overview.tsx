import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/images/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailOverviewViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/images/$resourceUid/detail/overview")(
		createStudioProjectIdImagesResourceUidDetailOverviewViewFn(
			"/studio-demo/studio/$projectId/images/$resourceUid/detail/overview",
		),
	);
});
