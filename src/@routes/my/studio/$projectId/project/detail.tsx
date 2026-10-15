import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/project/detail")({}).lazy(async () => {
	const { StudioProjectIdProjectDetailView } = await import(
		"~/editor-entry/ui/StudioProjectIdProjectDetailView"
	);
	return createLazyRoute("/my/studio/$projectId/project/detail")(
		StudioProjectIdProjectDetailView,
	);
});
