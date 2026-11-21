import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/export")({}).lazy(async () => {
	const { ProjectExportRoute } = await import("~studio/project-authoring/ui/ProjectExportRoute");
	return createLazyRoute("/_app/studio/$projectId/export")({
		component: ProjectExportRoute,
	});
});
