import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/notes")({}).lazy(async () => {
	const { createStudioProjectIdNotesViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdNotesViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/notes")(
		createStudioProjectIdNotesViewFn("/desktop/studio/$projectId/notes"),
	);
});
