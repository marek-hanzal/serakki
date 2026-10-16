import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/notes")({}).lazy(async () => {
	const { StudioProjectIdNotesView } = await import("~/editor-entry/ui/StudioProjectIdNotesView");
	return createLazyRoute("/editor-demo/studio/$projectId/notes")({
		component: StudioProjectIdNotesView,
	});
});
