import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/sfx/")({}).lazy(async () => {
	const { EditorSfxManager } = await import("~/sfx-authoring/ui/EditorSfxManager");
	return createLazyRoute("/editor-demo/studio/$projectId/sfx/")({
		component: EditorSfxManager,
	});
});
