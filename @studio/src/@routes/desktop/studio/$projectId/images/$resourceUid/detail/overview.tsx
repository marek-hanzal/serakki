import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/images/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailOverviewViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailOverviewViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/images/$resourceUid/detail/overview")(
		createStudioProjectIdImagesResourceUidDetailOverviewViewFn(
			"/desktop/studio/$projectId/images/$resourceUid/detail/overview",
		),
	);
});
