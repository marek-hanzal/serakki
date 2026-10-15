import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/music/")({}).lazy(async () => {
	const { StudioProjectIdMusicIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdMusicIndexView"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/music/")(StudioProjectIdMusicIndexView);
});
