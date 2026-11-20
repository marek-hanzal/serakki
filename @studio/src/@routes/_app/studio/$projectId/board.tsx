import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/board")({}).lazy(async () => {
	const { StudioProjectIdBoardView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdBoardView"
	);
	return createLazyRoute("/_app/studio/$projectId/board")(StudioProjectIdBoardView);
});
