import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/materials/$materialUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdMaterialsMaterialUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdMaterialsMaterialUidDetailViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/materials/$materialUid/detail")(
		createStudioProjectIdMaterialsMaterialUidDetailViewFn(
			"/my/studio/$projectId/materials/$materialUid",
		),
	);
});
