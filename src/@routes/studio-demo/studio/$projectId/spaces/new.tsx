import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/spaces/new")({}).lazy(
	async () => {
		const { StudioProjectIdSpacesNewView } = await import(
			"~/studio-entry/ui/StudioProjectIdSpacesNewView"
		);
		return createLazyRoute("/studio-demo/studio/$projectId/spaces/new")(
			StudioProjectIdSpacesNewView,
		);
	},
);
