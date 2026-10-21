import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/board")({}).lazy(async () => {
	const { StudioProjectIdBoardView } = await import("~/studio-entry/ui/StudioProjectIdBoardView");
	return createLazyRoute("/my/studio/$projectId/board")(StudioProjectIdBoardView);
});
