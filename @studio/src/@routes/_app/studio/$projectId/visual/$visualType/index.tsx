import { createFileRoute, createLazyRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/visual/$visualType/")({}).lazy(
	async () => {
		const { StudioVisualManagerRoute } = await import(
			"~studio/resource-authoring/ui/StudioVisualManagerRoute"
		);
		return createLazyRoute("/_app/studio/$projectId/visual/$visualType/")({
			component: () => {
				const { projectId, visualType } = Route.useParams();
				return (
					<StudioVisualManagerRoute
						key={visualType}
						type={visualType}
						projectId={projectId}
						filter={Route.useSearch().filter ?? "all"}
					/>
				);
			},
		});
	},
);
