import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/images/$resourceUid/detail/usage")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailUsageViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/images/$resourceUid/detail/usage")(
		createStudioProjectIdImagesResourceUidDetailUsageViewFn(
			"/my/studio/$projectId/images/$resourceUid/detail/usage",
		),
	);
});
