import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/notes")({}).lazy(async () => {
	const { StudioProjectIdNotesView } = await import("~/studio-entry/ui/StudioProjectIdNotesView");
	return createLazyRoute("/my/studio/$projectId/notes")({
		component: StudioProjectIdNotesView,
	});
});
