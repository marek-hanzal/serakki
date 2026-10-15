import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/notes")({}).lazy(async () => {
	const { createStudioProjectIdNotesViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdNotesViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/notes")(
		createStudioProjectIdNotesViewFn("/my/studio/$projectId/notes"),
	);
});
