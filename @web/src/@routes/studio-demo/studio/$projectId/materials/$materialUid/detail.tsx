import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/materials/$materialUid/detail",
)({}).lazy(async () => {
	const { createStudioProjectIdMaterialsMaterialUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdMaterialsMaterialUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/materials/$materialUid/detail")(
		createStudioProjectIdMaterialsMaterialUidDetailViewFn(
			"/studio-demo/studio/$projectId/materials/$materialUid",
		),
	);
});
