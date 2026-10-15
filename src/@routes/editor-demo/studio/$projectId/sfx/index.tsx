import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/sfx/")({}).lazy(async () => {
	const { StudioProjectIdSfxIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdSfxIndexView"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/sfx/")(StudioProjectIdSfxIndexView);
});
