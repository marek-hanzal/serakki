import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/music/")({}).lazy(async () => {
	const { EditorMusicManager } = await import("~/music-authoring/ui/EditorMusicManager");
	return createLazyRoute("/editor-demo/studio/$projectId/music/")({
		component: EditorMusicManager,
	});
});
