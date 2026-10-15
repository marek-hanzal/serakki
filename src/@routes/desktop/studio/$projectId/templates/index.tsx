import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/templates/")({}).lazy(async () => {
	const { StudioProjectIdTemplatesIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdTemplatesIndexView"
	);
	return createLazyRoute("/desktop/studio/$projectId/templates/")(
		StudioProjectIdTemplatesIndexView,
	);
});
