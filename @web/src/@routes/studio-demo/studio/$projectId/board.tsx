import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/board")({}).lazy(async () => {
	const { StudioProjectIdBoardView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdBoardView"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/board")(StudioProjectIdBoardView);
});
