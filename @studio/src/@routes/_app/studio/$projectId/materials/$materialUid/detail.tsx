import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/materials/$materialUid/detail")(
	{},
).lazy(async () => {
	const { StudioMaterialRoute } = await import(
		"~studio/material-authoring/ui/StudioMaterialRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/materials/$materialUid/detail")({
		component: StudioMaterialRoute,
	});
});
