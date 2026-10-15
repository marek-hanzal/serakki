import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/sfx/")({}).lazy(async () => {
	const { StudioProjectIdSfxIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdSfxIndexView"
	);
	return createLazyRoute("/my/studio/$projectId/sfx/")(StudioProjectIdSfxIndexView);
});
