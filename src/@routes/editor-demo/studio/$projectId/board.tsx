import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/board")({}).lazy(async () => {
	const { StudioProjectIdBoardView } = await import("~/editor-entry/ui/StudioProjectIdBoardView");
	return createLazyRoute("/editor-demo/studio/$projectId/board")(StudioProjectIdBoardView);
});
