import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/music/")({}).lazy(async () => {
	const { EditorMusicManager } = await import("~/music-authoring/ui/EditorMusicManager");
	return createLazyRoute("/my/studio/$projectId/music/")({
		component: EditorMusicManager,
	});
});
