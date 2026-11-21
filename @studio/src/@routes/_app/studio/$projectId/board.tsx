import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/board")({}).lazy(async () => {
	const { StudioBoardRoute } = await import("~studio/studio-board/ui/StudioBoardRoute");
	return createLazyRoute("/_app/studio/$projectId/board")({
		component: StudioBoardRoute,
	});
});
