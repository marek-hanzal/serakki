import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/usage")(
	{},
).lazy(async () => {
	const { StudioProjectIdImagesResourceUidDetailUsageView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdImagesResourceUidDetailUsageView"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/usage")({
		component: StudioProjectIdImagesResourceUidDetailUsageView,
	});
});
