import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/spaces/new")({}).lazy(async () => {
	const { StudioProjectIdSpacesNewView } = await import(
		"~/studio-entry/ui/StudioProjectIdSpacesNewView"
	);
	return createLazyRoute("/my/studio/$projectId/spaces/new")(StudioProjectIdSpacesNewView);
});
