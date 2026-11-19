import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/board")({}).lazy(async () => {
	const { StudioProjectIdBoardView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdBoardView"
	);
	return createLazyRoute("/desktop/studio/$projectId/board")(StudioProjectIdBoardView);
});
