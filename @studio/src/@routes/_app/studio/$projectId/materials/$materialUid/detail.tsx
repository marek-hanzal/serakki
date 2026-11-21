import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/materials/$materialUid/detail")(
	{},
).lazy(async () => {
	const { StudioProjectIdMaterialsMaterialUidDetailView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdMaterialsMaterialUidDetailView"
	);
	return createLazyRoute("/_app/studio/$projectId/materials/$materialUid/detail")({
		component: StudioProjectIdMaterialsMaterialUidDetailView,
	});
});
