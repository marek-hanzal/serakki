import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/music/")({}).lazy(async () => {
	const { EditorMusicManager } = await import("~/music-authoring/ui/EditorMusicManager");
	return createLazyRoute("/desktop/studio/$projectId/music/")({
		component: EditorMusicManager,
	});
});
