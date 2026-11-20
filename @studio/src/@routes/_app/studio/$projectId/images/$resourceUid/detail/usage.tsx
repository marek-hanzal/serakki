import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/usage")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailUsageViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailUsageViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/usage")(
		createStudioProjectIdImagesResourceUidDetailUsageViewFn(
			"/_app/studio/$projectId/images/$resourceUid/detail/usage",
		),
	);
});
