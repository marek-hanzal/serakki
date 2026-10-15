import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/build")({}).lazy(async () => {
	const { createStudioProjectIdBuildViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdBuildViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/build")(
		createStudioProjectIdBuildViewFn("/my/studio/$projectId/build"),
	);
});
