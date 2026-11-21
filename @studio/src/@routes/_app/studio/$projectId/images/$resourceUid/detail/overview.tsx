import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/overview")(
	{},
).lazy(async () => {
	const { StudioProjectIdImagesResourceUidDetailOverviewView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdImagesResourceUidDetailOverviewView"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/overview")({
		component: StudioProjectIdImagesResourceUidDetailOverviewView,
	});
});
