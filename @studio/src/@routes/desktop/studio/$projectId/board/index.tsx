import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/board/")({}).lazy(async () => {
	const { StudioProjectIdBoardIndexView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdBoardIndexView"
	);
	return createLazyRoute("/desktop/studio/$projectId/board/")(StudioProjectIdBoardIndexView);
});
