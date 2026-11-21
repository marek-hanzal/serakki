import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { StudioProjectIdImagesResourceUidDetailDeleteView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdImagesResourceUidDetailDeleteView"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/delete")({
		component: StudioProjectIdImagesResourceUidDetailDeleteView,
	});
});
