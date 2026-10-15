import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/notes")({}).lazy(async () => {
	const { createStudioProjectIdNotesViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdNotesViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/notes")(
		createStudioProjectIdNotesViewFn("/editor-demo/studio/$projectId/notes"),
	);
});
