import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/edit")({}).lazy(
	async () => {
		const { StudioVisualEdit } = await import("~studio/resource-authoring/ui/StudioVisualEdit");
		return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/edit")({
			component: () => {
				const { resourceUid } = Route.useParams();
				const search = Route.useSearch();
				return (
					<StudioVisualEdit
						key={resourceUid}
						filter={search.filter ?? "all"}
						query={search.query ?? ""}
						resourceUid={resourceUid}
						type="artwork"
					/>
				);
			},
		});
	},
);
