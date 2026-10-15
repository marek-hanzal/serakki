import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/sfx/")({}).lazy(async () => {
	const { StudioProjectIdSfxIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdSfxIndexView"
	);
	return createLazyRoute("/desktop/studio/$projectId/sfx/")(StudioProjectIdSfxIndexView);
});
