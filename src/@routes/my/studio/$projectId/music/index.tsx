import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/music/")({}).lazy(async () => {
	const { StudioProjectIdMusicIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdMusicIndexView"
	);
	return createLazyRoute("/my/studio/$projectId/music/")(StudioProjectIdMusicIndexView);
});
