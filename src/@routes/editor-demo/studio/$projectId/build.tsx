import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/build")({}).lazy(async () => {
	const { createStudioProjectIdBuildViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdBuildViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/build")(
		createStudioProjectIdBuildViewFn("/editor-demo/studio/$projectId/build"),
	);
});
