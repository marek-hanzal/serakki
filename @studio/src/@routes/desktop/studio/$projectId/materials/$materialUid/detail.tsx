import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/materials/$materialUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdMaterialsMaterialUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdMaterialsMaterialUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/materials/$materialUid/detail")(
		createStudioProjectIdMaterialsMaterialUidDetailViewFn(
			"/desktop/studio/$projectId/materials/$materialUid",
		),
	);
});
