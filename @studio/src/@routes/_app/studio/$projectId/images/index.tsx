import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/")({}).lazy(async () => {
	const { StudioVisualManagerRoute } = await import(
		"~studio/resource-authoring/ui/StudioVisualManagerRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/images/")({
		component: () => (
			<StudioVisualManagerRoute
				type="image"
				projectId={Route.useParams().projectId}
				search={Route.useSearch()}
			/>
		),
	});
});
