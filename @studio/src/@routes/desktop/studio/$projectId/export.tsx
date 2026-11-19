import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/export")({}).lazy(async () => {
	const { StudioProjectIdExportView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdExportView"
	);
	return createLazyRoute("/desktop/studio/$projectId/export")({
		component: StudioProjectIdExportView,
	});
});
