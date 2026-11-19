import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/notes")({}).lazy(async () => {
	const { StudioProjectIdNotesView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdNotesView"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/notes")({
		component: StudioProjectIdNotesView,
	});
});
