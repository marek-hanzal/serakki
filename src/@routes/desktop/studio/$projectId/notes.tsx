import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/notes")({}).lazy(async () => {
	const { StudioProjectIdNotesView } = await import("~/editor-entry/ui/StudioProjectIdNotesView");
	return createLazyRoute("/desktop/studio/$projectId/notes")({
		component: StudioProjectIdNotesView,
	});
});
