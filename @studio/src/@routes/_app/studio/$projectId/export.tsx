import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/export")({}).lazy(async () => {
	const { StudioProjectIdExportView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdExportView"
	);
	return createLazyRoute("/_app/studio/$projectId/export")({
		component: StudioProjectIdExportView,
	});
});
