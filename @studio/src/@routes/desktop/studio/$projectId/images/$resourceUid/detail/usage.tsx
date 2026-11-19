import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/images/$resourceUid/detail/usage")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailUsageViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/images/$resourceUid/detail/usage")(
		createStudioProjectIdImagesResourceUidDetailUsageViewFn(
			"/desktop/studio/$projectId/images/$resourceUid/detail/usage",
		),
	);
});
