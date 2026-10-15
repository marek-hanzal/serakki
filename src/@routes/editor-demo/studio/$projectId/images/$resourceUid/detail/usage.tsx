import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/editor-demo/studio/$projectId/images/$resourceUid/detail/usage",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailUsageViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/images/$resourceUid/detail/usage")(
		createStudioProjectIdImagesResourceUidDetailUsageViewFn(
			"/editor-demo/studio/$projectId/images/$resourceUid/detail/usage",
		),
	);
});
