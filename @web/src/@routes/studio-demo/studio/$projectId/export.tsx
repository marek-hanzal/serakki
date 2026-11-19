import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/export")({}).lazy(async () => {
	const { StudioProjectIdExportView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdExportView"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/export")({
		component: StudioProjectIdExportView,
	});
});
