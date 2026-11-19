import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/notes")({}).lazy(async () => {
	const { StudioProjectIdNotesView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdNotesView"
	);
	return createLazyRoute("/desktop/studio/$projectId/notes")({
		component: StudioProjectIdNotesView,
	});
});
