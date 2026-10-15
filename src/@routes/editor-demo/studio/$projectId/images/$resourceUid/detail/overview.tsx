import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/editor-demo/studio/$projectId/images/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailOverviewViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/images/$resourceUid/detail/overview")(
		createStudioProjectIdImagesResourceUidDetailOverviewViewFn(
			"/editor-demo/studio/$projectId/images/$resourceUid/detail/overview",
		),
	);
});
