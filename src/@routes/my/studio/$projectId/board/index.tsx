import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/board/")({}).lazy(async () => {
	const { StudioProjectIdBoardIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdBoardIndexView"
	);
	return createLazyRoute("/my/studio/$projectId/board/")(StudioProjectIdBoardIndexView);
});
