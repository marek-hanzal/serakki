import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/board/")({}).lazy(async () => {
	const { StudioProjectIdBoardIndexView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdBoardIndexView"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/board/")(StudioProjectIdBoardIndexView);
});
