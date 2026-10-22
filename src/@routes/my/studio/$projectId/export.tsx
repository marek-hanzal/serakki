import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/export")({}).lazy(async () => {
	const { StudioProjectIdExportView } = await import(
		"~/studio-entry/ui/StudioProjectIdExportView"
	);
	return createLazyRoute("/my/studio/$projectId/export")({
		component: StudioProjectIdExportView,
	});
});
