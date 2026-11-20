import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/board/")({}).lazy(async () => {
	const { StudioProjectIdBoardIndexView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdBoardIndexView"
	);
	return createLazyRoute("/_app/studio/$projectId/board/")(StudioProjectIdBoardIndexView);
});
