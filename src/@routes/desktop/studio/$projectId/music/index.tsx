import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/music/")({}).lazy(async () => {
	const { StudioProjectIdMusicIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdMusicIndexView"
	);
	return createLazyRoute("/desktop/studio/$projectId/music/")(StudioProjectIdMusicIndexView);
});
