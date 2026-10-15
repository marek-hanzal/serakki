import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/board/")({}).lazy(async () => {
	const { StudioProjectIdBoardIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdBoardIndexView"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/board/")(StudioProjectIdBoardIndexView);
});
