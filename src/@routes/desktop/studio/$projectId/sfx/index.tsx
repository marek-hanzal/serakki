import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/sfx/")({}).lazy(async () => {
	const { EditorSfxManager } = await import("~/sfx-authoring/ui/EditorSfxManager");
	return createLazyRoute("/desktop/studio/$projectId/sfx/")({
		component: EditorSfxManager,
	});
});
