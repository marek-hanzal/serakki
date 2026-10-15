import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/templates/")({}).lazy(async () => {
	const { StudioProjectIdTemplatesIndexView } = await import(
		"~/editor-entry/ui/StudioProjectIdTemplatesIndexView"
	);
	return createLazyRoute("/my/studio/$projectId/templates/")(StudioProjectIdTemplatesIndexView);
});
