import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/sfx/")({}).lazy(async () => {
	const { EditorSfxManager } = await import("~/sfx-authoring/ui/EditorSfxManager");
	return createLazyRoute("/my/studio/$projectId/sfx/")({
		component: EditorSfxManager,
	});
});
