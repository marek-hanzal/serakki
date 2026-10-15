import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/build")({}).lazy(async () => {
	const { createStudioProjectIdBuildViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdBuildViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/build")(
		createStudioProjectIdBuildViewFn("/desktop/studio/$projectId/build"),
	);
});
