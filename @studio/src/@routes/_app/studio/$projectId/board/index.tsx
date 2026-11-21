import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/board/")({}).lazy(async () => {
	const { StudioPlayableBoardRoute } = await import(
		"~studio/studio-board/ui/StudioPlayableBoardRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/board/")({
		component: StudioPlayableBoardRoute,
	});
});
