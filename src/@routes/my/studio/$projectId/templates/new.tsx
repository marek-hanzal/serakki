import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/templates/new")({}).lazy(async () => {
	const { StudioProjectIdTemplatesNewView } = await import(
		"~/editor-entry/ui/StudioProjectIdTemplatesNewView"
	);
	return createLazyRoute("/my/studio/$projectId/templates/new")(StudioProjectIdTemplatesNewView);
});
