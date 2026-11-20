import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/notes")({}).lazy(async () => {
	const { StudioProjectIdNotesView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdNotesView"
	);
	return createLazyRoute("/_app/studio/$projectId/notes")({
		component: StudioProjectIdNotesView,
	});
});
