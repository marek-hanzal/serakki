import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/spaces/new")({}).lazy(async () => {
	const { StudioProjectIdSpacesNewView } = await import(
		"~/studio-entry/ui/StudioProjectIdSpacesNewView"
	);
	return createLazyRoute("/desktop/studio/$projectId/spaces/new")(StudioProjectIdSpacesNewView);
});
