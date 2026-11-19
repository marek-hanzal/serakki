import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/images/$resourceUid/detail/usage",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailUsageViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/images/$resourceUid/detail/usage")(
		createStudioProjectIdImagesResourceUidDetailUsageViewFn(
			"/studio-demo/studio/$projectId/images/$resourceUid/detail/usage",
		),
	);
});
